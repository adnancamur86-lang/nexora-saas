import {
  ActionRowBuilder,
  ApplicationCommandType,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ContextMenuCommandBuilder,
  EmbedBuilder,
  ModalBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle
} from "discord.js";
import ms from "ms";
import { LOG_TYPES, SETUP_FIELDS, TICKET_TYPES } from "../constants.js";
import { createEmbed, embedTitleWithEmoji } from "../embeds.js";
import { buttonEmoji, emojiMarkup, ensureEmojiPack } from "../emojis.js";
import { parseIdList, randomId, safeChannelName, toDisplayDate, truncate } from "../utils.js";

const panelCreationLocks = new Set();

import kurulumCmd from "./kurulum.js";
import ticketPanelCmd from "./ticket-panel.js";

function withEmoji(ctx, button, asset) {
  const emoji = buttonEmoji(ctx, asset);
  return emoji ? button.setEmoji(emoji) : button;
}

export function isStaff(ctx, member) {
  if (!member) return false;
  const staffRoleId = ctx.store.get("settings.staffRoleId");
  const guardRoleId = ctx.store.get("settings.guardRoleId");
  const seniorRoleId = ctx.store.get("settings.seniorStaffRoleId");
  const ekipSorumlusuRoleId = "1484172983978168360";
  const managementRoleId = "1484172813182177320";

  return (
    ctx.config.ownerIds.includes(member.id) ||
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.permissions.has(PermissionFlagsBits.ManageGuild) ||
    (staffRoleId ? member.roles.cache.has(staffRoleId) : false) ||
    (guardRoleId ? member.roles.cache.has(guardRoleId) : false) ||
    (seniorRoleId ? member.roles.cache.has(seniorRoleId) : false) ||
    member.roles.cache.has(ekipSorumlusuRoleId) ||
    member.roles.cache.has(managementRoleId)
  );
}

function isOwner(ctx, member) {
  return ctx.config.ownerIds.includes(member.id) || member.id === member.guild?.ownerId;
}

async function requireStaff(ctx, interaction) {
  if (isStaff(ctx, interaction.member)) return true;
  await interaction.reply({ content: "Bu komutu kullanmak icin yetkili olman gerekiyor.", flags: 64 });
  return false;
}

async function requireOwner(ctx, interaction) {
  if (isOwner(ctx, interaction.member)) return true;
  await interaction.reply({ content: "Bu komutu sadece bot sahibi kullanabilir.", flags: 64 });
  return false;
}

async function requireDmPermission(ctx, interaction) {
  const member = interaction.member;
  if (
    isOwner(ctx, member) ||
    member?.permissions.has(PermissionFlagsBits.Administrator) ||
    member?.permissions.has(PermissionFlagsBits.ManageGuild)
  ) {
    return true;
  }

  await interaction.reply({ content: "Bu komutu kullanmak icin sunucuyu yonetme yetkin olmasi gerekiyor.", flags: 64 });
  return false;
}

function parseDuration(input) {
  if (!input) return null;
  const parsed = ms(input);
  if (typeof parsed !== "number" || Number.isNaN(parsed)) throw new Error("Sure formati gecersiz. Ornek: 10m, 2h, 7d");
  return parsed;
}

function parseUserId(input) {
  if (!input) return null;
  const value = String(input).trim().replace(/[<@!>]/g, "");
  return /^\d{16,22}$/.test(value) ? value : null;
}

function roleInfoMenu(ctx, roleId) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`roleinfo:${roleId}`)
      .setPlaceholder("Üye listesi filtresi seçin...")
      .addOptions([
        { label: "Roldeki Kişiler", value: "members", emoji: buttonEmoji(ctx, "role_mark") },
        { label: "ID Listesi", value: "ids", emoji: buttonEmoji(ctx, "stats_mark") },
        { label: "Etiket Listesi", value: "tags", emoji: buttonEmoji(ctx, "link_mark") },
        { label: "İsim Listesi", value: "names", emoji: buttonEmoji(ctx, "role_mark") },
        { label: "Seste Olanlar", value: "voice", emoji: buttonEmoji(ctx, "voice_ring") },
        { label: "Çevrimiçi Üyeler", value: "online", emoji: buttonEmoji(ctx, "stats_chart") },
        { label: "Çevrimdışı Üyeler", value: "offline", emoji: buttonEmoji(ctx, "log_pulse") },
        { label: "Botlar", value: "bots", emoji: buttonEmoji(ctx, "tools_spin") }
      ])
  );
}

export function buildRoleInfoComponents(ctx, roleId) {
  const refreshButton = withEmoji(
    new ButtonBuilder()
      .setCustomId(`roleinfo:refresh:${roleId}`)
      .setLabel("Yenile")
      .setStyle(ButtonStyle.Secondary),
    "tools_spin"
  );
  return [
    roleInfoMenu(ctx, roleId),
    new ActionRowBuilder().addComponents(refreshButton)
  ];
}

async function sendRoleInfoToChannel(ctx, interaction, role, team = null) {
  const embed = ctx.moderationService.buildRoleInfoEmbed(ctx, role, interaction.user, team);
  const content = team
    ? `<@&${role.id}> **${team.name}** ekip rol bilgisi`
    : `<@&${role.id}> rol bilgisi`;
  // Normalize component builders to plain API objects to avoid runtime
  // errors when some items are not builder instances.
  const rawComponents = buildRoleInfoComponents(ctx, role.id);
  const safeComponents = Array.isArray(rawComponents)
    ? rawComponents.map((row) => (row && typeof row.toJSON === "function") ? row.toJSON() : row)
    : rawComponents;

  await interaction.channel.send({
    content,
    embeds: [embed],
    components: safeComponents
  });
  return interaction.reply({
    content: `✅ **${role.name}** rol bilgisi kanala gönderildi.${team ? ` (Ekip: **${team.name}**)` : ""}`,
    flags: 64
  });
}

function summaryEmbed(ctx, title, description, asset = "log_pulse", fields = []) {
  return createEmbed(ctx, embedTitleWithEmoji(ctx, asset, title), description, { asset, fields });
}

function parseUserIdList(raw) {
  return parseIdList(raw)
    .map((entry) => entry.replace(/[<@!>]/g, ""))
    .filter((entry) => /^\d{16,22}$/.test(entry));
}

function canManageRole(interaction, role) {
  const botMember = interaction.guild.members.me;
  const actor = interaction.member;
  const botCanManage = botMember?.permissions.has(PermissionFlagsBits.ManageRoles) && role.position < botMember.roles.highest.position;
  const actorCanManage = actor?.permissions.has(PermissionFlagsBits.Administrator) || interaction.user.id === interaction.guild.ownerId || role.position < actor.roles.highest.position;
  return Boolean(botCanManage && actorCanManage);
}

export const slashCommands = [
  ticketPanelCmd.data, kurulumCmd.data,
  new SlashCommandBuilder().setName("guard-ekle").setDescription("Guard listesine uye ekler").addUserOption((option) => option.setName("kullanici").setDescription("Eklenecek kullanici").setRequired(true)),
  new SlashCommandBuilder().setName("guard-cikar").setDescription("Guard listesinden uye cikarir").addUserOption((option) => option.setName("kullanici").setDescription("Cikarilacak kullanici").setRequired(true)),
  new SlashCommandBuilder().setName("guard-liste").setDescription("Guard listesini gosterir"),
  new SlashCommandBuilder().setName("toplu-rolver").setDescription("ID, etiket veya bosluklu liste ile toplu rol verir").addRoleOption((option) => option.setName("rol").setDescription("Verilecek rol secin").setRequired(true)).addStringOption((option) => option.setName("uyeler").setDescription("Uye listesi girin").setRequired(true)).addStringOption((option) => option.setName("sebep").setDescription("Log sebebi girin").setRequired(false)),
  new SlashCommandBuilder().setName("toplu-rolal").setDescription("ID, etiket veya bosluklu liste ile toplu rol alir").addRoleOption((option) => option.setName("rol").setDescription("Alinacak rol secin").setRequired(true)).addStringOption((option) => option.setName("uyeler").setDescription("Uye listesi girin").setRequired(true)).addStringOption((option) => option.setName("sebep").setDescription("Log sebebi girin").setRequired(false)),
  new SlashCommandBuilder().setName("rol").setDescription("Rol sistemi")
    .addSubcommand((sub) => sub.setName("ver").setDescription("Rol verir").addUserOption((option) => option.setName("uye").setDescription("Uye secin").setRequired(true)).addRoleOption((option) => option.setName("rol").setDescription("Rol secin").setRequired(true)))
    .addSubcommand((sub) => sub.setName("al").setDescription("Rol alir").addUserOption((option) => option.setName("uye").setDescription("Uye secin").setRequired(true)).addRoleOption((option) => option.setName("rol").setDescription("Rol secin").setRequired(true)))
    .addSubcommand((sub) => sub.setName("log").setDescription("Rol gecmisini gosterir").addUserOption((option) => option.setName("uye").setDescription("Uye secin").setRequired(true)))
    .addSubcommand((sub) => sub.setName("bilgi").setDescription("Rol bilgisi gosterir").addRoleOption((option) => option.setName("rol").setDescription("Rol secin").setRequired(true))),
  new SlashCommandBuilder().setName("ban").setDescription("Ban sistemi")
    .addSubcommand((sub) => sub.setName("ver").setDescription("Kullaniciyi banlar").addUserOption((option) => option.setName("uye").setDescription("Uye secin").setRequired(true)).addStringOption((option) => option.setName("sebep").setDescription("Sebep girin").setRequired(true)))
    .addSubcommand((sub) => sub.setName("bilgi").setDescription("Ban detaylarini gosterir").addStringOption((option) => option.setName("uye_id").setDescription("Kullanici ID'si").setRequired(true))),
  new SlashCommandBuilder().setName("unban").setDescription("Kullanicinin yasaklamasini kaldirir").addStringOption((option) => option.setName("uye_id").setDescription("Kullanici ID'si").setRequired(true)).addStringOption((option) => option.setName("sebep").setDescription("Sebep").setRequired(false)),
  new SlashCommandBuilder().setName("mute").setDescription("Mute uygular").addUserOption((option) => option.setName("uye").setDescription("Uye secin").setRequired(true)).addStringOption((option) => option.setName("sure").setDescription("Sure girin").setRequired(true)).addStringOption((option) => option.setName("sebep").setDescription("Sebep girin").setRequired(true)),
  new SlashCommandBuilder().setName("oto-rol").setDescription("Sunucuya girenlere otomatik verilecek rolü ayarlar").setDefaultMemberPermissions(PermissionFlagsBits.Administrator).addRoleOption(opt => opt.setName("rol").setDescription("Otomatik verilecek rol").setRequired(true)),
  new SlashCommandBuilder().setName("dm").setDescription("2014 Kingdom DM bildirim sistemi").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) => sub.setName("gönder").setDescription("Secilen roldeki uyelere 2014 Kingdom DM bildirimi gonderir")
      .addRoleOption((option) => option.setName("rol").setDescription("DM gidecek rol").setRequired(true))
      .addStringOption((option) => option.setName("mesaj").setDescription("Gonderilecek mesaj").setRequired(true).setMaxLength(1800))
      .addStringOption((option) => option.setName("baslik").setDescription("DM basligi").setRequired(false).setMaxLength(100))),
  new SlashCommandBuilder().setName("davetler").setDescription("Davet sayisini gosterir").addUserOption((option) => option.setName("uye").setDescription("Uye").setRequired(false)),
  new SlashCommandBuilder().setName("uyari").setDescription("Uyarı sistemi, bir kullanıcıya uyarı verebilirsiniz (etkinlik ve araba yasağı da verebilirsiniz.)")
    .addSubcommand(sub => sub.setName("ver").setDescription("Uyari verir").addUserOption(opt => opt.setName("uye").setDescription("Uye secin").setRequired(true)).addIntegerOption(opt => opt.setName("miktar").setDescription("Uyari miktari").setRequired(true)).addStringOption(opt => opt.setName("sebep").setDescription("Sebep").setRequired(true)))
    .addSubcommand(sub => sub.setName("sil").setDescription("Uyari siler").addUserOption(opt => opt.setName("uye").setDescription("Uye secin").setRequired(true)).addIntegerOption(opt => opt.setName("miktar").setDescription("Silinecek miktar").setRequired(true))),
  new SlashCommandBuilder().setName("kategori-ayarla").setDescription("Ticket veya Ekip kategorilerini ayarlar").setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption(opt => opt.setName("tip").setDescription("Ayaralanacak kategori tipi").setRequired(true).addChoices(
        { name: "Ekip Başvuru", value: "ekipbasvuruCategoryId" }
    ))
    .addChannelOption(opt => opt.setName("kategori").setDescription("Kategori kanalını seçin").setRequired(true).addChannelTypes(ChannelType.GuildCategory)),
  new SlashCommandBuilder().setName("çekiliş").setDescription("Gelişmiş çekiliş sistemi")
    .addSubcommand(sub => sub.setName("başlat").setDescription("Çekiliş başlatır")
      .addStringOption(opt => opt.setName("ödül").setDescription("Çekiliş ödülü").setRequired(true).setMaxLength(100))
      .addStringOption(opt => opt.setName("süre").setDescription("Çekiliş süresi (örn: 1h, 30m, 2d)").setRequired(true))
      .addIntegerOption(opt => opt.setName("kazanan").setDescription("Kazanan sayısı").setRequired(false).setMinValue(1).setMaxValue(10))
      .addRoleOption(opt => opt.setName("rol").setDescription("Katılım için gerekli rol").setRequired(false))
      .addStringOption(opt => opt.setName("açıklama").setDescription("Çekiliş açıklaması").setRequired(false).setMaxLength(500)))
    .addSubcommand(sub => sub.setName("bitir").setDescription("Çekilişi bitirir")
      .addStringOption(opt => opt.setName("mesaj_id").setDescription("Çekiliş mesaj ID'si").setRequired(true)))
    .addSubcommand(sub => sub.setName("liste").setDescription("Çekiliş katılımcılarını gösterir")
      .addStringOption(opt => opt.setName("mesaj_id").setDescription("Çekiliş mesaj ID'si").setRequired(true))),
  new SlashCommandBuilder().setName("mesaj").setDescription("Bot üzerinden mesaj gönderir").setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addChannelOption(opt => opt.setName("kanal").setDescription("Mesajın gönderileceği kanal").setRequired(true).addChannelTypes(ChannelType.GuildText))
    .addStringOption(opt => opt.setName("içerik").setDescription("Mesaj içeriği").setRequired(true).setMaxLength(4000))
    .addBooleanOption(opt => opt.setName("embed").setDescription("Embed olarak gönder").setRequired(false)),
  new SlashCommandBuilder().setName("kategori-kanal-sil").setDescription("Seçilen kategorideki tüm kanalları siler").setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addChannelOption(opt => opt.setName("kategori").setDescription("Kategori kanalını seçin").setRequired(true).addChannelTypes(ChannelType.GuildCategory)),
  new SlashCommandBuilder().setName("sil").setDescription("Belirtilen sayıda mesajı siler").setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption(opt => opt.setName("sayi").setDescription("Silinecek mesaj sayısı (1-100)").setRequired(true).setMinValue(1).setMaxValue(100)),
  new SlashCommandBuilder().setName("emoji-sync").setDescription("Sunucu emojilerini senkronize eder ve emoji2 klasöründen yükler")
    .addBooleanOption(opt =>
      opt.setName("yukle")
        .setDescription("emoji2 klasöründen eksik emojileri yükle (True önerilir)")
        .setRequired(false)),
  new SlashCommandBuilder().setName("setup").setDescription("Log kanallarını oluşturur").setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
];

async function handleRol(ctx, interaction) {
  if (!(await requireStaff(ctx, interaction))) return;
  const sub = interaction.options.getSubcommand();

  if (sub === "ver" || sub === "al") {
    const user = interaction.options.getUser("uye", true);
    const role = interaction.options.getRole("rol", true);
    const member = await interaction.guild.members.fetch(user.id).catch(() => null);
    if (!member) return interaction.reply({ content: "Uye bulunamadi.", flags: 64 });
    if (!canManageRole(interaction, role)) return interaction.reply({ content: "Yetkiniz yetmiyor.", flags: 64 });

    if (sub === "ver") {
      await member.roles.add(role).catch(() => null);
      await ctx.moderationService.recordRoleHistory({ guild: interaction.guild, userId: member.id, roleId: role.id, roleName: role.name, action: "add", executorId: interaction.user.id, source: "Komutla Verme" });
      return interaction.reply({ content: `${member} icin rol verildi.` });
    } else {
      await member.roles.remove(role).catch(() => null);
      await ctx.moderationService.recordRoleHistory({ guild: interaction.guild, userId: member.id, roleId: role.id, roleName: role.name, action: "remove", executorId: interaction.user.id, source: "Komutla Kaldirma" });
      return interaction.reply({ content: `${member} icin rol alindi.` });
    }
  }

  if (sub === "log") {
    const user = interaction.options.getUser("uye", true);
    const history = ctx.moderationService.getRoleHistory(user.id).slice(-10).reverse();
    return interaction.reply({
      embeds: [summaryEmbed(ctx, "Rol Gecmisi", history.length ? history.map(e => `[${toDisplayDate(e.createdAt)}] <@${e.executorId}>: ${e.action === "add" ? "+" : "-"} <@&${e.roleId}>`).join("\n") : "Kayit yok.", "role_mark")]
    });
  }

  if (sub === "bilgi") {
    const role = interaction.options.getRole("rol", true);
    const team = ctx.moderationService.findTeamByRoleId(role.id);
    return sendRoleInfoToChannel(ctx, interaction, role, team);
  }
}

async function handleTopluRol(ctx, interaction) {
  if (!(await requireStaff(ctx, interaction))) return;
  const role = interaction.options.getRole("rol", true);
  const rawMembers = interaction.options.getString("uyeler", true);
  if (!canManageRole(interaction, role)) return interaction.reply({ content: "Yetkiniz yetmiyor.", flags: 64 });

  await interaction.deferReply();
  const ids = parseUserIdList(rawMembers);
  let success = 0;
  for (const id of ids) {
    const member = await interaction.guild.members.fetch(id).catch(() => null);
    if (member) {
      if (interaction.commandName === "toplu-rolver") await member.roles.add(role).catch(() => null);
      else await member.roles.remove(role).catch(() => null);
      success++;
    }
  }
  return interaction.editReply({ content: `Islem tamamlandi. Basarili: ${success}` });
}

async function handlePenalty(ctx, interaction) {
  if (!(await requireStaff(ctx, interaction))) return;

  if (interaction.commandName === "ban") {
    const sub = interaction.options.getSubcommand();
    
    if (sub === "ver") {
      const user = interaction.options.getUser("uye", true);
      const reason = interaction.options.getString("sebep", true);
      await ctx.moderationService.addBan(interaction.guild, user, interaction.user.id, reason);
      return interaction.reply({ content: `✅ ${user.tag} yasaklandi.` });
    }
    
    if (sub === "bilgi") {
      const userId = interaction.options.getString("uye_id", true).trim();
      if (!/^\d{17,20}$/.test(userId)) {
        return interaction.reply({ content: "❌ Geçersiz Kullanıcı ID'si.", flags: 64 });
      }

      await interaction.deferReply();

      const banInfo = await interaction.guild.bans.fetch(userId).catch(() => null);
      const penalties = ctx.store.get("moderation.penalties", []) || [];
      const activeBan = penalties.find(p => p.userId === userId && (p.type === "ban" || p.type === "permaban") && p.active);

      if (!banInfo && !activeBan) {
        return interaction.editReply({ content: "❌ Bu kullanıcı sunucudan yasaklı değil veya bot veri tabanında bir yasaklama kaydı bulunamadı." });
      }

      const banEmoji = emojiMarkup(ctx, "ban_alert") || "🚫";
      const userEmoji = emojiMarkup(ctx, "role_mark") || "👤";
      const staffEmoji = emojiMarkup(ctx, "staff_tools") || "🤖";
      const reasonEmoji = emojiMarkup(ctx, "warning_mark") || "⚠️";
      const timeEmoji = emojiMarkup(ctx, "meeting_bell") || "⏰";

      const reason = banInfo?.reason || activeBan?.reason || "Belirtilmemiş";
      const executorMention = activeBan?.executorId ? `<@${activeBan.executorId}>` : "Bilinmiyor";
      const formattedTime = activeBan?.createdAt 
        ? `<t:${Math.floor(new Date(activeBan.createdAt).getTime() / 1000)}:F>` 
        : "Bilinmiyor";

      const embed = new EmbedBuilder()
        .setColor("#ff0000")
        .setTitle(`${banEmoji} Yasaklama Bilgisi`)
        .addFields(
          { name: `${userEmoji} Kullanıcı:`, value: `<@${userId}> (\`${userId}\`)`, inline: false },
          { name: `${staffEmoji} Yasaklayan Yetkili:`, value: executorMention, inline: true },
          { name: `${timeEmoji} Yasaklanma Tarihi:`, value: formattedTime, inline: true },
          { name: `${reasonEmoji} Sebep:`, value: `\`\`\`${reason}\`\`\``, inline: false }
        )
        .setFooter({ text: "madcore | Yasaklama Bilgi Sistemi", iconURL: ctx.client.user.displayAvatarURL() })
        .setTimestamp();

      return interaction.editReply({ embeds: [embed] });
    }
  }

  if (interaction.commandName === "unban") {
    const userId = interaction.options.getString("uye_id", true);
    const note = interaction.options.getString("sebep") || "Komutla yasaklama kaldirildi.";
    const result = await ctx.moderationService.removeBan(interaction.guild, userId, interaction.user.id, note);
    if (result.blockedByPermanent) {
      return interaction.reply({ content: `❌ Bu kullanıcının kalıcı yasaklaması (Permaban) bulunuyor. Önce onu kaldırmalısınız.` });
    }
    return interaction.reply({ content: `✅ <@${userId}> yasaklaması kaldırıldı.` });
  }

  if (interaction.commandName === "mute") {
    const user = interaction.options.getUser("uye", true);
    const reason = interaction.options.getString("sebep", true);
    const duration = parseDuration(interaction.options.getString("sure", true));
    const member = await interaction.guild.members.fetch(user.id).catch(() => null);
    if (!member) return interaction.reply({ content: "Uye bulunamadi.", flags: 64 });
    await ctx.moderationService.addMute(interaction.guild, member, duration, interaction.user.id, reason);
    return interaction.reply({ content: `✅ ${user.tag} susturuldu.` });
  }
}

async function handleKategori(ctx, interaction) {
  if (!(await requireStaff(ctx, interaction))) return;
  const tip = interaction.options.getString("tip", true);
  const channel = interaction.options.getChannel("kategori", true);

  if (tip === "teamCategoryId") {
    await ctx.store.set(`settings.${tip}`, channel.id);
  } else {
    await ctx.store.set(`settings.categories.${tip}`, channel.id);
  }

  return interaction.reply({ content: `✅ Kategori başarıyla güncellendi: **${channel.name}**` });
}

async function handleSil(ctx, interaction) {
  const amount = interaction.options.getInteger("sayi", true);
  await interaction.channel.bulkDelete(amount, true);
  return interaction.reply({ content: `✅ **${amount}** mesaj başarıyla silindi.`, flags: 64 });
}

async function handleEmojiSync(ctx, interaction) {
  if (!(await requireStaff(ctx, interaction))) return;
  const upload = interaction.options.getBoolean("yukle") ?? true;

  await interaction.deferReply({ flags: 64 });
  await interaction.editReply({ content: "⏳ Emoji işlemi başladı, lütfen bekleyin..." }).catch(() => null);

  let lastProgressAt = 0;
  const onProgress = (message) => {
    const now = Date.now();
    if (now - lastProgressAt < 800) return;
    lastProgressAt = now;
    interaction.editReply({ content: message }).catch(() => null);
  };

  try {
    const result = await ensureEmojiPack(ctx, interaction.guild, {
      upload,
      onProgress,
      customOnly: true
    });
    const sampleKeys = ["warning_mark", "ban_mark", "role_mark", "ticket_wave", "voice_ring", "status_live"];
    const mapped = sampleKeys
      .map((key) => {
        const emoji = buttonEmoji(ctx, key);
        return emoji ? `${key} → :${emoji.name}:` : null;
      })
      .filter(Boolean)
      .slice(0, 6)
      .join("\n");

    return interaction.editReply({
      content: [
        "✅ **Emoji senkronizasyonu tamamlandı.**",
        `• Sunucuda GIF: **${result.animated}**`,
        `• Sunucuda PNG: **${result.static}**`,
        upload ? `• Yeni yüklenen: **${result.uploaded ?? 0}**` : null,
        upload ? `• Zaten vardı: **${result.skipped ?? 0}**` : null,
        upload ? `• Hata: **${result.failed ?? 0}**` : null,
        upload ? `• Klasördeki dosya: **${result.total ?? 0}**` : null,
        "",
        mapped ? `**Bot eşleşmeleri (örnek):**\n${mapped}` : "⚠️ Bot eşleşmesi bulunamadı. Sunucuda emoji var mı kontrol edin."
      ].filter(Boolean).join("\n")
    });
  } catch (error) {
    ctx.logger.error(error);
    return interaction.editReply({
      content: `❌ Emoji işlemi başarısız: **${error.message}**`
    }).catch(() => null);
  }
}

async function handleDm(ctx, interaction) {
  if (!(await requireDmPermission(ctx, interaction))) return;

  const sub = interaction.options.getSubcommand();
  if (sub !== "gönder") {
    return interaction.reply({ content: "DM alt komutu bulunamadi.", flags: 64 });
  }

  const role = interaction.options.getRole("rol", true);
  const message = interaction.options.getString("mesaj", true).trim();
  const customTitle = interaction.options.getString("baslik")?.trim();
  const title = customTitle ? `MADCORE | ${customTitle}` : "MADCORE BILDIRIM SISTEMI";

  if (!message) {
    return interaction.reply({ content: "Gonderilecek mesaj bos olamaz.", flags: 64 });
  }

  await interaction.deferReply({ flags: 64 });
  await interaction.editReply({ content: `[MADCORE] ${role} rolundeki uye listesi yukleniyor...` }).catch(() => null);

  const result = await ctx.announcementService.announceToRole(
    role,
    title,
    ["**MADCORE sunucusundan yeni bildirim var.**", "", message].join("\n"),
    "dm_mail",
    {
      color: 0x00cec9,
      footer: "Madcore DM Sistemi",
      requireFullFetch: true,
      author: {
        name: "MADCORE BILDIRIM SISTEMI",
        iconURL: interaction.guild.iconURL({ extension: "png", size: 128 }) ?? undefined
      },
      onProgress: async ({ processed, total, success, failed }) => {
        await interaction.editReply({
          content: [
            `[MADCORE] ${role} rolune DM gonderiliyor...`,
            `Islenen: **${processed}/${total}**`,
            `Basarili: **${success}** | Basarisiz: **${failed}**`
          ].join("\n")
        });
      }
    }
  );

  if (result.aborted) {
    return interaction.editReply({
      content: [
        `[MADCORE] DM gonderimi baslatilmadi.`,
        `Sebep: Bot rol uyelerini tam yukleyemedi, sadece onbellekteki **${result.cachedRoleMembers}** kisiyi gorebildi.`,
        "",
        "Cozum: Discord Developer Portal > Bot > Privileged Gateway Intents bolumunden **Server Members Intent** acilmali.",
        "Sonra botu tamamen kapatip yeniden baslatin ve komutu tekrar deneyin.",
        result.fetchError ? `Teknik hata: \`${result.fetchError}\`` : null
      ].filter(Boolean).join("\n")
    });
  }

  return interaction.editReply({
    content: [
      `[MADCORE] DM gonderimi tamamlandi.`,
      `Rol: ${role}`,
      `Hedeflenen uye: **${result.total}**`,
      `DM ulasan: **${result.success}**`,
      `Ulasmayan: **${result.failed}**`,
      result.failed > 0 ? "Not: Ulasmayanlarda DM kapali, bot engelli veya Discord DM kisiti olabilir." : null
    ].filter(Boolean).join("\n")
  });
}

async function handleSetup(ctx, interaction) {
  if (!(await requireStaff(ctx, interaction))) return;
  
  await interaction.deferReply();
  
  const guild = interaction.guild;
  const createdChannels = [];
  const failedChannels = [];
  
  // Create a category for log channels
  let logCategory;
  try {
    logCategory = await guild.channels.create({
      name: 'Log Kanalları',
      type: ChannelType.GuildCategory
    });
    createdChannels.push(`Kategori: ${logCategory.name}`);
  } catch (error) {
    failedChannels.push('Kategori oluşturulamadı');
    return interaction.editReply({ content: '❌ Log kategorisi oluşturulamadı.' });
  }
  
  // Create channels for each log type
  for (const logType of LOG_TYPES) {
    try {
      const channel = await guild.channels.create({
        name: logType.label,
        type: ChannelType.GuildText,
        parent: logCategory.id,
        permissionOverwrites: [
          {
            id: guild.id,
            deny: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]
          },
          {
            id: guild.roles.everyone,
            deny: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]
          }
        ]
      });
      
      // Store the channel ID in the store
      await ctx.store.set(`settings.logChannels.${logType.key}`, channel.id);
      createdChannels.push(`${logType.label}: ${channel}`);
    } catch (error) {
      failedChannels.push(logType.label);
      ctx.logger.error(`Failed to create channel for ${logType.label}: ${error.message}`);
    }
  }
  
  const embed = createEmbed(ctx, 'Log Kanalları Kurulumu', 
    `✅ Başarıyla oluşturulan kanallar: **${createdChannels.length}**\n❌ Başarısız olan kanallar: **${failedChannels.length}**`,
    { 
      fields: [
        { name: 'Başarılı', value: createdChannels.slice(0, 10).join('\n') || 'Yok', inline: false },
        { name: 'Başarısız', value: failedChannels.slice(0, 10).join('\n') || 'Yok', inline: false }
      ]
    }
  );
  
  return interaction.editReply({ embeds: [embed] });
}

async function handleKategoriKanalSil(ctx, interaction) {
  if (!(await requireStaff(ctx, interaction))) return;

  await interaction.deferReply();

  const category = interaction.options.getChannel("kategori", true);
  if (category.type !== ChannelType.GuildCategory) {
    return interaction.editReply({ content: "Lütfen bir kategori seçin." });
  }

  const channels = category.children.cache;
  const deletedChannels = [];
  const failedChannels = [];

  for (const channel of channels.values()) {
    try {
      await channel.delete();
      deletedChannels.push(channel.name);
    } catch (error) {
      failedChannels.push(channel.name);
      ctx.logger.error(`Failed to delete channel ${channel.name}: ${error.message}`);
    }
  }

  const embed = createEmbed(ctx, 'Kategori Kanalları Silme',
    `✅ Başarıyla silinen kanallar: **${deletedChannels.length}**\n❌ Başarısız olan kanallar: **${failedChannels.length}**`,
    {
      fields: [
        { name: 'Silinen', value: deletedChannels.slice(0, 10).join('\n') || 'Yok', inline: false },
        { name: 'Başarısız', value: failedChannels.slice(0, 10).join('\n') || 'Yok', inline: false }
      ]
    }
  );

  return interaction.editReply({ embeds: [embed] });
}

async function handleUyari(ctx, interaction) {
  if (!(await requireStaff(ctx, interaction))) return;

  const sub = interaction.options.getSubcommand();
  const user = interaction.options.getUser("uye", true);
  const member = await interaction.guild.members.fetch(user.id).catch(() => null);
  if (!member) return interaction.reply({ content: "Uye bulunamadi.", flags: 64 });

  const timestamp = Math.floor(Date.now() / 1000);

  if (sub === "ver") {
    const miktar = interaction.options.getInteger("miktar", true);
    const sebep = interaction.options.getString("sebep", true);

    // Get current warning count
    const currentWarnings = ctx.store.get(`warnings.${user.id}`, 0);
    const newWarnings = currentWarnings + miktar;
    ctx.store.set(`warnings.${user.id}`, newWarnings);

    // Give role based on warning count (e.g., "3x" for 3 warnings)
    const roleName = `${newWarnings}x`;
    let role = interaction.guild.roles.cache.find(r => r.name === roleName);
    if (!role) {
      try {
        role = await interaction.guild.roles.create({
          name: roleName,
          color: 0xff0000,
          reason: `Uyari rolü oluşturuldu`
        });
      } catch (error) {
        ctx.logger.error(`Failed to create role ${roleName}: ${error.message}`);
      }
    }

    if (role) {
      try {
        await member.roles.add(role);
      } catch (error) {
        ctx.logger.error(`Failed to add role ${roleName} to ${user.id}: ${error.message}`);
      }
    }

    // Remove old warning roles
    for (let i = 1; i < newWarnings; i++) {
      const oldRoleName = `${i}x`;
      const oldRole = interaction.guild.roles.cache.find(r => r.name === oldRoleName);
      if (oldRole && member.roles.cache.has(oldRole.id)) {
        try {
          await member.roles.remove(oldRole);
        } catch (error) {
          ctx.logger.error(`Failed to remove role ${oldRoleName} from ${user.id}: ${error.message}`);
        }
      }
    }

    // Send styled log embed to penalty channel
    const checkEmoji = emojiMarkup(ctx, "warning_mark") || "✅";
    const banEmoji = emojiMarkup(ctx, "ban_alert") || "🚫";
    const userEmoji = emojiMarkup(ctx, "role_mark") || "👤";
    const staffEmoji = emojiMarkup(ctx, "staff_tools") || "🤖";
    const reasonEmoji = emojiMarkup(ctx, "warning_mark") || "⚠️";

    const mainEmbed = new EmbedBuilder()
      .setColor("#1a1a1a")
      .setAuthor({
        name: interaction.guild.name,
        iconURL: "https://cdn.discordapp.com/attachments/1221850745784111135/1515453442703888507/KAJA_SAMARRA.png?ex=6a2f0f80&is=6a2dbe00&hm=963762ce1c276bea912bae189f141d4f7c288e32c11248021e70e6b83c1b28f9&"
      })
      .setThumbnail(member.displayAvatarURL({ dynamic: true }))
      .setDescription(`${checkEmoji} <@${interaction.user.id}> tarafından bir kişiye <t:${timestamp}:R> uyarı verildi.`)
      .addFields(
        { name: `${banEmoji} Ceza Türü:`, value: "`UYARI`", inline: true },
        { name: `${userEmoji} Uyarı Alan:`, value: `<@${user.id}>`, inline: true },
        { name: `${staffEmoji} Uyarı Veren:`, value: `<@${interaction.user.id}>`, inline: true },
        { name: `${reasonEmoji} Sebep:`, value: `\`\`\`${sebep}\`\`\``, inline: false },
        { name: "Miktar:", value: `${miktar}x`, inline: true },
        { name: "Toplam:", value: `${newWarnings}x`, inline: true },
        { name: "Tarih:", value: `<t:${timestamp}:R>`, inline: true }
      )
      .setFooter({ text: "madcore | Uyarı Sistemi.", iconURL: ctx.client.user.displayAvatarURL() });

    const smallEmbed = new EmbedBuilder()
      .setColor("#ff0000")
      .setThumbnail(member.displayAvatarURL({ dynamic: true }))
      .addFields(
        { name: "CEZA ALDI", value: `Oyuncu: ${member.displayName}\nCezası: ${newWarnings}`, inline: false }
      );

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`penalty_info_${Date.now()}`)
        .setLabel(`Ceza ID: #${Math.random().toString(36).slice(2, 8).toUpperCase()}`)
        .setStyle(ButtonStyle.Secondary)
        .setEmoji(buttonEmoji(ctx, "warning_mark") || "⚠️")
        .setDisabled(true)
    );

    // Send to penalty log channel
    const logChannel = interaction.guild.channels.cache.get("1512929336817356880");
    if (logChannel) {
      await logChannel.send({ embeds: [mainEmbed, smallEmbed], components: [row] }).catch(() => null);
    }

    return interaction.reply({ embeds: [mainEmbed], content: `${member} kullanıcısına ${miktar} uyarı verildi. Toplam uyarı: ${newWarnings}. ${role ? `Rol verildi: ${role.name}` : ''}` });

  } else if (sub === "sil") {
    const miktar = interaction.options.getInteger("miktar", true);

    const currentWarnings = ctx.store.get(`warnings.${user.id}`, 0);
    const newWarnings = Math.max(0, currentWarnings - miktar);
    ctx.store.set(`warnings.${user.id}`, newWarnings);

    // Remove warning roles
    for (let i = newWarnings + 1; i <= currentWarnings; i++) {
      const roleName = `${i}x`;
      const role = interaction.guild.roles.cache.find(r => r.name === roleName);
      if (role && member.roles.cache.has(role.id)) {
        try {
          await member.roles.remove(role);
        } catch (error) {
          ctx.logger.error(`Failed to remove role ${roleName} from ${user.id}: ${error.message}`);
        }
      }
    }

    // Send styled log embed for warning removal
    const checkEmoji = emojiMarkup(ctx, "warning_mark") || "✅";
    const banEmoji = emojiMarkup(ctx, "ban_alert") || "🚫";
    const userEmoji = emojiMarkup(ctx, "role_mark") || "👤";
    const staffEmoji = emojiMarkup(ctx, "staff_tools") || "🤖";

    const mainEmbed = new EmbedBuilder()
      .setColor("#1a1a1a")
      .setAuthor({
        name: interaction.guild.name,
        iconURL: "https://cdn.discordapp.com/attachments/1221850745784111135/1515453442703888507/KAJA_SAMARRA.png?ex=6a2f0f80&is=6a2dbe00&hm=963762ce1c276bea912bae189f141d4f7c288e32c11248021e70e6b83c1b28f9&"
      })
      .setThumbnail(member.displayAvatarURL({ dynamic: true }))
      .setDescription(`${checkEmoji} <@${interaction.user.id}> tarafından bir kişiden <t:${timestamp}:R> uyarı silindi.`)
      .addFields(
        { name: `${banEmoji} Ceza Türü:`, value: "`UYARI SİLİNDİ`", inline: true },
        { name: `${userEmoji} Uyarı Alınan:`, value: `<@${user.id}>`, inline: true },
        { name: `${staffEmoji} Silen:`, value: `<@${interaction.user.id}>`, inline: true },
        { name: "Miktar:", value: `${miktar}x`, inline: true },
        { name: "Kalan:", value: `${newWarnings}x`, inline: true },
        { name: "Tarih:", value: `<t:${timestamp}:R>`, inline: true }
      )
      .setFooter({ text: "madcore | Uyarı Sistemi.", iconURL: ctx.client.user.displayAvatarURL() });

    const smallEmbed = new EmbedBuilder()
      .setColor("#00ff00")
      .setThumbnail(member.displayAvatarURL({ dynamic: true }))
      .addFields(
        { name: "CEZA SİLİNDİ", value: `Oyuncu: ${member.displayName}\nKalan Cezası: ${newWarnings}`, inline: false }
      );

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`penalty_remove_${Date.now()}`)
        .setLabel(`Ceza ID: #${Math.random().toString(36).slice(2, 8).toUpperCase()}`)
        .setStyle(ButtonStyle.Secondary)
        .setEmoji(buttonEmoji(ctx, "warning_mark") || "⚠️")
        .setDisabled(true)
    );

    // Send to penalty log channel
    const logChannel = interaction.guild.channels.cache.get("1512929336817356880");
    if (logChannel) {
      await logChannel.send({ embeds: [mainEmbed, smallEmbed], components: [row] }).catch(() => null);
    }

    return interaction.reply({ embeds: [mainEmbed], content: `${member} kullanıcısından ${miktar} uyarı silindi. Kalan uyarı: ${newWarnings}` });
  }
}

async function handleMesaj(ctx, interaction) {
  const kanal = interaction.options.getChannel("kanal", true);
  const embed = interaction.options.getBoolean("embed") || false;

  if (!kanal.isTextBased()) {
    return interaction.reply({ content: "Geçersiz kanal.", flags: 64 });
  }

  const modal = new ModalBuilder()
    .setCustomId(`mesaj_modal_${kanal.id}_${embed ? "1" : "0"}`)
    .setTitle("Mesaj Gönder");

  const icerikInput = new TextInputBuilder()
    .setCustomId("icerik")
    .setLabel("Mesaj İçeriği")
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true)
    .setMaxLength(4000);

  const row = new ActionRowBuilder().addComponents(icerikInput);
  modal.addComponents(row);

  return interaction.showModal(modal);
}

async function handleCekilis(ctx, interaction) {
  const sub = interaction.options.getSubcommand();

  if (sub === "başlat") {
    const odul = interaction.options.getString("ödül", true);
    const sure = interaction.options.getString("süre", true);
    const kazanan = interaction.options.getInteger("kazanan") || 1;
    const rol = interaction.options.getRole("rol");
    const aciklama = interaction.options.getString("açıklama");

    // Parse duration
    const durationMs = ms(sure);
    if (!durationMs || durationMs < 1000) {
      return interaction.reply({ content: "Geçersiz süre formatı. Örnek: 1h, 30m, 2d", flags: 64 });
    }

    const endTime = Date.now() + durationMs;
    const timestamp = Math.floor(endTime / 1000);

    const checkEmoji = emojiMarkup(ctx, "ticket_donate") || "🎁";
    const timeEmoji = emojiMarkup(ctx, "status_live") || "⏰";
    const userEmoji = emojiMarkup(ctx, "role_mark") || "👤";
    const prizeEmoji = emojiMarkup(ctx, "star_loop") || "🏆";

    const embed = new EmbedBuilder()
      .setColor("#ffd700")
      .setAuthor({
        name: "🎉 GELİŞMİŞ ÇEKİLİŞ SİSTEMİ 🎉",
        iconURL: "https://cdn.discordapp.com/attachments/1221850745784111135/1515453442703888507/KAJA_SAMARRA.png?ex=6a2f0f80&is=6a2dbe00&hm=963762ce1c276bea912bae189f141d4f7c288e32c11248021e70e6b83c1b28f9&"
      })
      .setDescription(`${checkEmoji} **Ödül:** ${odul}\n${timeEmoji} **Bitiş:** <t:${timestamp}:R> (<t:${timestamp}>)\n${userEmoji} **Kazanan Sayısı:** ${kazanan}\n${rol ? `🔒 **Gerekli Rol:** ${rol}` : ""}\n${aciklama ? `\n📝 **Açıklama:** ${aciklama}` : ""}`)
      .addFields(
        { name: "👥 Katılımcı Sayısı", value: "0", inline: true },
        { name: "🎁 Ödül", value: odul, inline: true },
        { name: "⏰ Durum", value: "🟢 Aktif", inline: true }
      )
      .setFooter({ text: "madcore | Çekiliş Sistemi", iconURL: ctx.client.user.displayAvatarURL() })
      .setTimestamp();

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`giveaway_join_temp`)
        .setLabel("🎉 Katıl")
        .setStyle(ButtonStyle.Primary)
        .setEmoji("🎉")
    );

    const message = await interaction.channel.send({ embeds: [embed], components: [row] });

    const updatedRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`giveaway_join_${message.id}`)
        .setLabel("🎉 Katıl")
        .setStyle(ButtonStyle.Primary)
        .setEmoji("🎉")
    );

    await message.edit({ components: [updatedRow] });

    // Store giveaway data
    ctx.store.set(`giveaways.${message.id}`, {
      prize: odul,
      endTime,
      winnerCount: kazanan,
      requiredRole: rol?.id || null,
      participants: [],
      hostId: interaction.user.id,
      channelId: interaction.channel.id,
      messageId: message.id,
      description: aciklama || null
    });

    // Schedule end
    setTimeout(async () => {
      const giveaway = ctx.store.get(`giveaways.${message.id}`);
      if (!giveaway || giveaway.ended) return;

      await endGiveaway(ctx, message.id);
    }, durationMs);

    return interaction.reply({ content: `✅ Çekiliş başlatıldı!`, flags: 64 });

  } else if (sub === "bitir") {
    const mesajId = interaction.options.getString("mesaj_id", true);
    const giveaway = ctx.store.get(`giveaways.${mesajId}`);

    if (!giveaway) {
      return interaction.reply({ content: "Çekiliş bulunamadı.", flags: 64 });
    }

    await endGiveaway(ctx, mesajId);
    return interaction.reply({ content: "✅ Çekiliş bitirildi!", flags: 64 });

  } else if (sub === "liste") {
    const mesajId = interaction.options.getString("mesaj_id", true);
    const giveaway = ctx.store.get(`giveaways.${mesajId}`);

    if (!giveaway) {
      return interaction.reply({ content: "Çekiliş bulunamadı.", flags: 64 });
    }

    const participants = giveaway.participants || [];
    const participantList = participants.length > 0 
      ? participants.map(id => `<@${id}>`).join("\n")
      : "Henüz katılımcı yok.";

    const embed = new EmbedBuilder()
      .setColor("#00ff00")
      .setTitle("👥 Çekiliş Katılımcıları")
      .setDescription(participantList)
      .addFields(
        { name: "Toplam Katılımcı", value: `${participants.length}`, inline: true },
        { name: "Kazanan Sayısı", value: `${giveaway.winnerCount}`, inline: true }
      )
      .setFooter({ text: "madcore | Çekiliş Sistemi" });

    return interaction.reply({ embeds: [embed] });
  }
}

async function endGiveaway(ctx, messageId) {
  const giveaway = ctx.store.get(`giveaways.${messageId}`);
  if (!giveaway || giveaway.ended) return;

  giveaway.ended = true;
  ctx.store.set(`giveaways.${messageId}`, giveaway);

  const participants = giveaway.participants || [];
  let winners = [];

  if (participants.length > 0) {
    const shuffled = [...participants].sort(() => Math.random() - 0.5);
    winners = shuffled.slice(0, giveaway.winnerCount);
  }

  const prizeEmoji = emojiMarkup(ctx, "star_loop") || "🏆";
  const winnerEmoji = emojiMarkup(ctx, "ticket_donate") || "🎁";

  const embed = new EmbedBuilder()
    .setColor(winners.length > 0 ? "#00ff00" : "#ff0000")
    .setTitle(winners.length > 0 ? "🎉 ÇEKİLİŞ BİTTİ - KAZANANLAR" : "😢 ÇEKİLİŞ BİTTİ - KAZANAN YOK")
    .setDescription(winners.length > 0 
      ? `${prizeEmoji} **Ödül:** ${giveaway.prize}\n${winnerEmoji} **Kazananlar:**\n${winners.map(id => `<@${id}>`).join("\n")}`
      : `${prizeEmoji} **Ödül:** ${giveaway.prize}\n😢 Hiç katılımcı olmadı.`)
    .addFields(
      { name: "👥 Katılımcı Sayısı", value: `${participants.length}`, inline: true },
      { name: "🎁 Ödül", value: giveaway.prize, inline: true }
    )
    .setFooter({ text: "Neverpack | Çekiliş Sistemi" })
    .setTimestamp();

  const channel = await ctx.client.channels.fetch(giveaway.channelId).catch(() => null);
  if (channel) {
    const message = await channel.messages.fetch(messageId).catch(() => null);
    if (message) {
      await message.edit({ embeds: [embed], components: [] });
    }
    await channel.send({ embeds: [embed] });
  }
}

export async function executeCommand(ctx, interaction) {
  const key = interaction.commandName;
  await ctx.statsService.recordCommand(interaction.user.id, key);

  switch (key) {
    case "ticket-panel": return ticketPanelCmd.execute(ctx, interaction);
    case "kurulum": return kurulumCmd.execute(interaction, ctx);
    case "setup": return handleSetup(ctx, interaction);
    case "rol": return handleRol(ctx, interaction);
    case "toplu-rolver":
    case "toplu-rolal": return handleTopluRol(ctx, interaction);
    case "ban":
    case "unban":
    case "mute": return handlePenalty(ctx, interaction);
    case "kategori-ayarla": return handleKategori(ctx, interaction);
    case "kategori-kanal-sil": return handleKategoriKanalSil(ctx, interaction);
    case "uyari": return handleUyari(ctx, interaction);
    case "sil": return handleSil(ctx, interaction);
    case "emoji-sync": return handleEmojiSync(ctx, interaction);
    case "dm": return handleDm(ctx, interaction);
    case "çekiliş": return handleCekilis(ctx, interaction);
    case "mesaj": return handleMesaj(ctx, interaction);
    case "davetler": {
      const u = interaction.options.getUser("uye") ?? interaction.user;
      return interaction.reply({ content: `${u} davet sayisi: **${ctx.store.get(`invites.${u.id}`, 0)}**` });
    }
    case "guard-liste": {
      if (!(await requireStaff(ctx, interaction))) return;
      const list = ctx.guardService.listGuards();
      return interaction.reply({ content: list.length ? list.map(id => `<@${id}>`).join("\n") : "Bos." });
    }
    case "guard-ekle": {
      if (!(await requireStaff(ctx, interaction))) return;
      const user = interaction.options.getUser("kullanici", true);
      await ctx.guardService.addGuard(user.id);
      return interaction.reply({ content: `${user} guard listesine eklendi.` });
    }
    case "guard-cikar": {
      if (!(await requireStaff(ctx, interaction))) return;
      const user = interaction.options.getUser("kullanici", true);
      await ctx.guardService.removeGuard(user.id);
      return interaction.reply({ content: `${user} guard listesinden cikarildi.` });
    }
    case "oto-rol": {
      if (!(await requireStaff(ctx, interaction))) return;
      await ctx.store.set("settings.autoRoleId", interaction.options.getRole("rol").id);
      return interaction.reply({ content: "Oto rol ayarlandı." });
    }
    default: return interaction.reply({ content: "Komut bulunamadi.", flags: 64 });
  }
}