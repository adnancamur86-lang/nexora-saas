import { executeCommand } from "./commands/index.js";
import { handleComponentInteraction } from "./interactions.js";
import { createEmbed, embedTitleWithEmoji } from "./embeds.js";
import { ensureEmojiPack, initEmojiRegistry, emojiMarkup } from "./emojis.js";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActivityType,
  EmbedBuilder,
  AttachmentBuilder,
  PermissionFlagsBits,
  AuditLogEvent,
  time
} from "discord.js";
import { joinVoiceChannel } from "@discordjs/voice";
import Canvas from "canvas";

function deletedMessageRecord(ctx, message) {
  const cached = ctx.store.get(`archives.messages.${message.channelId}`, []);
  return cached.find((entry) => entry.id === message.id) ?? null;
}

function isLogChannel(ctx, channelId) {
  return Object.values(ctx.store.get("settings.logChannels", {})).includes(channelId);
}

// Canvas yuvarlak köşe fonksiyonu
function voiceChannelLabel(channel) {
  return channel ? `${channel} (${channel.name})` : "Yok";
}

function roundRect(ctxCanvas, x, y, width, height, radius, fill, stroke) {
  ctxCanvas.beginPath();
  ctxCanvas.moveTo(x + radius, y);
  ctxCanvas.lineTo(x + width - radius, y);
  ctxCanvas.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctxCanvas.lineTo(x + width, y + height - radius);
  ctxCanvas.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctxCanvas.lineTo(x + radius, y + height);
  ctxCanvas.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctxCanvas.lineTo(x, y + radius);
  ctxCanvas.quadraticCurveTo(x, y, x + radius, y);
  ctxCanvas.closePath();
  if (fill) ctxCanvas.fill();
  if (stroke) ctxCanvas.stroke();
}

export function registerEvents(ctx) {
  ctx.client.once("clientReady", async (client) => {
    ctx.logger.info(`Bot hazir: ${client.user.tag}`);

    client.user.setPresence({
      status: "online",
      activities: [
        {
          name: "2014 kingdom",
          type: ActivityType.Streaming,
          url: "https://www.twitch.tv/2014kingdom"
        }
      ]
    });

    const voiceChannelId = process.env.VOICE_CHANNEL_ID;
    if (voiceChannelId) {
      const channel = client.channels.cache.get(voiceChannelId) || await client.channels.fetch(voiceChannelId).catch(() => null);
      if (channel) {
        joinVoiceChannel({
          channelId: channel.id,
          guildId: channel.guild.id,
          adapterCreator: channel.guild.voiceAdapterCreator,
          selfDeaf: true,
          selfMute: false
        });
      }
    }

    if (ctx.config.autoRegisterCommands) {
      const payload = ctx.commands.map((command) => command.toJSON());
      if (ctx.config.guildId) {
        await client.application.commands.set(payload, ctx.config.guildId);
      } else {
        await client.application.commands.set(payload);
      }
    }

    const guild = ctx.config.guildId ? client.guilds.cache.get(ctx.config.guildId) : client.guilds.cache.first();
    if (guild) {
      ensureEmojiPack(ctx, guild, { upload: false })
        .then((result) => ctx.logger.info(`Emoji hazir: ${result.animated} GIF, ${result.static} PNG`))
        .catch((error) => ctx.logger.warn(`Emoji senkron hatasi: ${error.message}`));
      await ctx.inviteService.loadInvites(guild);
    }
  });

  const processedInteractions = new Set();
  ctx.client.on("interactionCreate", async (interaction) => {
    if (processedInteractions.has(interaction.id)) return;
    processedInteractions.add(interaction.id);
    setTimeout(() => processedInteractions.delete(interaction.id), 10000);

    try {
      if (interaction.isChatInputCommand() || interaction.isUserContextMenuCommand()) {
        ctx.logService.send("command", {
          title: "Komut Kullanildi",
          description: `${interaction.user} \`${interaction.commandName}\` komutunu kullandi.`,
          asset: "tools_spin"
        }).catch(() => null);

        await executeCommand(ctx, interaction);
        return;
      }

      if (interaction.isButton() || interaction.isModalSubmit() || interaction.isStringSelectMenu() || interaction.isRoleSelectMenu() || interaction.isChannelSelectMenu()) {
        await handleComponentInteraction(ctx, interaction);
      }
    } catch (error) {
      if (error.code === 10062 || error.code === 40060) return;
      ctx.logger.error(error);
      if (interaction.replied || interaction.deferred) {
        await interaction.editReply({ content: `Bir hata oluştu: ${error.message}` }).catch(() => null);
      } else {
        await interaction.reply({ content: `Bir hata oluştu: ${error.message}`, flags: 64 }).catch(() => null);
      }
    }
  });

  ctx.client.on("messageCreate", async (message) => {
    await ctx.backupService.archiveMessage(message);
    await ctx.guardService.handleMessage(message);

    if (!message.author?.bot) {
      const nameApprovalChannelId = ctx.store.get("settings.nameApprovalChannelId");
      if (nameApprovalChannelId && message.channelId === nameApprovalChannelId) {
        const requestedName = message.content.trim();
        if (requestedName.length > 0 && requestedName.length < 100) {
          // GÖRSELDEKİ TASARIM
          const embed = new EmbedBuilder()
            .setColor("#2b2d31")
            .setAuthor({ name: message.author.username, iconURL: message.author.displayAvatarURL() })
            .setDescription(`| ${message.author} adlı kişi **IC İsim** talep etti.`)
            .addFields(
              { name: "👤 Kullanıcı:", value: `\`\`\`${message.author.id}\`\`\``, inline: false },
              { name: "📖 İstediği İsim.", value: `\`\`\`${requestedName}\`\`\``, inline: false }
            )
            .setThumbnail(message.author.displayAvatarURL())
            .setFooter({ text: `2014 KİNGDOM | 2014 KİNGDOM.net`, iconURL: ctx.client.user.displayAvatarURL() });

          const row = new ActionRowBuilder().addComponents(
            // customId içine ismi de ekliyoruz ki onaylandığında çekebilelim
            new ButtonBuilder().setCustomId(`icapprove:onayla:${message.author.id}:${requestedName.replace(/:/g, " ")}`).setLabel("Onayla").setEmoji("✅").setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId(`icapprove:uygunsuz:${message.author.id}`).setLabel("Uygunsuz İsim | Red").setEmoji("❌").setStyle(ButtonStyle.Danger),
            new ButtonBuilder().setCustomId(`icapprove:unlu:${message.author.id}`).setLabel("Ünlü İsmi | Red").setEmoji("❌").setStyle(ButtonStyle.Danger),
            new ButtonBuilder().setCustomId(`icapprove:blacklist:${message.author.id}`).setLabel("Blacklist İsim | Red").setEmoji("❌").setStyle(ButtonStyle.Danger),
            new ButtonBuilder().setCustomId(`icapprove:ozel:${message.author.id}`).setLabel("Özel Sebep | Red").setEmoji("❌").setStyle(ButtonStyle.Danger)
          );

          await message.reply({ embeds: [embed], components: [row] }).catch(() => null);
          await ctx.logService.send("icname", {
            title: "IC Isim Talebi",
            description: `${message.author} IC isim talebi olusturdu.`,
            executor: `${message.author}`,
            resultHeader: "Talep Kayda Alindi",
            resultText: "talep kaydini tuttum",
            diffSign: "+",
            fields: [
              { name: "Kullanici", value: `${message.author.tag} (${message.author.id})`, inline: false },
              { name: "Kanal", value: `${message.channel}`, inline: true },
              { name: "Talep Edilen Isim", value: requestedName, inline: false }
            ],
            asset: "log_pulse"
          }).catch(() => null);
        }
      }
    }
  });

  ctx.client.on("voiceStateUpdate", async (oldState, newState) => {
    if (oldState.channelId === newState.channelId) return;

    const member = newState.member ?? oldState.member;
    if (!member?.user?.id) return;

    const oldChannel = oldState.channel;
    const newChannel = newState.channel;
    let title = "Ses Hareketi";
    let description = `${member} ses kanalinda hareket etti.`;
    let resultHeader = "Ses Hareketi";
    let diffSign = "+";

    if (!oldChannel && newChannel) {
      title = "Ses Kanalina Giris";
      description = `${member} ${newChannel} kanalina girdi.`;
      resultHeader = "Kanala Giris";
      diffSign = "+";
    } else if (oldChannel && !newChannel) {
      title = "Ses Kanalindan Cikis";
      description = `${member} ${oldChannel} kanalindan cikti.`;
      resultHeader = "Kanaldan Cikis";
      diffSign = "-";
    } else if (oldChannel && newChannel) {
      title = "Ses Kanali Degisti";
      description = `${member} ${oldChannel} kanalindan ${newChannel} kanalina gecti.`;
      resultHeader = "Kanal Degisikligi";
      diffSign = "!";
    }

    await ctx.logService.send("voice", {
      title,
      description,
      executor: `${member}`,
      resultHeader,
      resultText: "ses logunu tuttum",
      diffSign,
      fields: [
        { name: "Kullanici", value: `${member.user.tag} (${member.id})`, inline: false },
        { name: "Eski Kanal", value: voiceChannelLabel(oldChannel), inline: true },
        { name: "Yeni Kanal", value: voiceChannelLabel(newChannel), inline: true }
      ],
      asset: "voice_ring"
    }).catch(() => null);
  });

  ctx.client.on("messageDelete", async (message) => {
    if (!message.guild) return;
    const archived = deletedMessageRecord(ctx, message);
    await ctx.logService.send("messageDelete", {
      title: "Mesaj Silindi",
      description: `${message.author ?? "Bilinmeyen kullanici"} tarafindan bir mesaj silindi.`,
      fields: [
        { name: "Kanal", value: `${message.channel}`, inline: true },
        { name: "Icerik", value: archived?.content ?? message.content ?? "-", inline: false }
      ],
      asset: "log_pulse"
    });
  });

  // --- BAN LOG SİSTEMİ ---
  ctx.client.on("guildBanAdd", async (ban) => {
    const auditLogs = await ban.guild.fetchAuditLogs({ limit: 1, type: AuditLogEvent.MemberBanAdd }).catch(() => null);
    const logEntry = auditLogs?.entries.first();
    const executor = logEntry?.executor;
    const reason = logEntry?.reason ?? "Sebep belirtilmedi.";

    await ctx.logService.send("ban", {
      title: "🚫 Üye Yasaklandı",
      description: `${ban.user} sunucudan yasaklandı.`,
      executor: executor ? `<@${executor.id}>` : "Bilinmeyen Yetkili",
      fields: [
        { name: "Yasaklanan", value: `${ban.user.tag} (\`${ban.user.id}\`)`, inline: false },
        { name: "Sebep", value: reason, inline: false }
      ],
      asset: "ban_alert"
    }).catch(() => null);
  });

  // --- OTO ROL VE HOŞGELDİN ---
  ctx.client.on("guildMemberAdd", async (member) => {
    // Kullanıcının belirttiği Kayıtsız Üye rolü
    const otoRolId = ctx.store.get("settings.autoRoleId") || "1484172989711908956";
    const role = member.guild.roles.cache.get(otoRolId);
    if (role) await member.roles.add(role).catch(() => null);

    try {
      const accountAgeDays = Math.floor((Date.now() - member.user.createdTimestamp) / (1000 * 60 * 60 * 24));
      const isSecure = accountAgeDays >= 7;

      const creationDate = new Intl.DateTimeFormat("tr-TR", {
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      }).format(member.user.createdAt);

      const joinCount = member.guild.memberCount;

      const welcomeEmbed = new EmbedBuilder()
        .setColor("#2b2d31")
        .setAuthor({ name: member.user.tag, iconURL: member.user.displayAvatarURL() })
        .setThumbnail(member.user.displayAvatarURL({ dynamic: true }))
        .setDescription(
          `${emojiMarkup(ctx, "dm_mail")} · \`Kullanıcı:\` ${member} - \`${member.user.username}\`\n` +
          `${emojiMarkup(ctx, "role_mark")} · \`Kullanıcı ID:\` ${member.id}\n` +
          `${emojiMarkup(ctx, "meeting_bell")} · \`Hesap oluşturma tarihi:\` ${creationDate}\n` +
          `${emojiMarkup(ctx, "status_live")} · \`Sunucuya giriş sırası:\` ${joinCount}/${joinCount}\n` +
          `${emojiMarkup(ctx, "secure_glow")} · \`Hesap güvenliği :\` ${isSecure ? "Güvenli ✔" : "Güvenli Değil ❌"}\n` +
          `${emojiMarkup(ctx, "secure_glow")} · Merhabalar, sunucumuza hoşgeldiniz! Sunucumuza katıldığın için üzerine **Kayıtsız Üye** rolünü verdim!\n\n` +
          `***2014 kingdom - 2014 kingdom Bots***`
        )
        .setImage(ctx.store.get("settings.theme.welcomeBannerUrl") || "https://media.discordapp.net/attachments/1484173939818369136/1500501101150371840/welcome.png")
        .setFooter({ text: `2014 kingdom | Hoşgeldin!`, iconURL: ctx.client.user.displayAvatarURL() });

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setLabel('Kurallar').setURL('https://discord.com/channels/1484172623935045642/1484173939818369136').setStyle(ButtonStyle.Link),
        new ButtonBuilder().setLabel('2014.net').setURL('https://2014kingdom.net').setStyle(ButtonStyle.Link)
      );

      await member.send({ embeds: [welcomeEmbed], components: [row] }).catch(() => null);
    } catch (e) {
      ctx.logger.error(`Hoşgeldin DM hatası: ${e.message}`);
    }

    await ctx.logService.send("memberJoin", {
      title: "📥 Sunucuya Katılım",
      description: `${member} (\`${member.id}\`) giriş yaptı.`,
      color: 0x2ecc71,
      asset: "log_pulse"
    }).catch(() => null);

    await ctx.guardService.handleGuildMemberAdd(member);
  });

  ctx.client.on("guildMemberRemove", async (member) => {
    await ctx.logService.send("memberLeave", {
      title: "📤 Sunucudan Ayrılma",
      description: `<@${member.id}> (\`${member.user.tag}\` - \`${member.id}\`) ayrıldı.`,
      color: 0xe74c3c,
      asset: "log_pulse"
    }).catch(() => null);
  });

  ctx.client.on("guildMemberUpdate", async (oldMember, newMember) => {
    const added = newMember.roles.cache.filter((role) => !oldMember.roles.cache.has(role.id));
    const removed = oldMember.roles.cache.filter((role) => !newMember.roles.cache.has(role.id));

    if (added.size > 0) {
      const executor = await ctx.moderationService.fetchRoleExecutor(newMember.guild);
      for (const [, role] of added) {
        await ctx.moderationService.recordRoleHistory({ guild: newMember.guild, userId: newMember.id, roleId: role.id, roleName: role.name, action: "add", executorId: executor?.id ?? null, source: "Sağ tık / Manuel" });
      }
    }

    if (removed.size > 0) {
      const executor = await ctx.moderationService.fetchRoleExecutor(newMember.guild);
      for (const [, role] of removed) {
        await ctx.moderationService.recordRoleHistory({ guild: newMember.guild, userId: newMember.id, roleId: role.id, roleName: role.name, action: "remove", executorId: executor?.id ?? null, source: "Sağ tık / Manuel" });
      }
    }
  });

  ctx.client.on("channelCreate", async (channel) => {
    await ctx.logService.send("channelCreate", {
      title: "📁 Kanal Oluşturuldu",
      description: `${channel} açıldı.`,
      asset: "log_pulse"
    });

    await ctx.guardService.handleChannelCreate(channel);
  });

  ctx.client.on("channelDelete", async (channel) => {
    await ctx.logService.send("channelDelete", {
      title: "🗑️ Kanal Silindi",
      description: `${channel.name} silindi.`,
      asset: "log_pulse"
    });

    await ctx.guardService.handleChannelDelete(channel);
  });

  ctx.client.on("roleCreate", async (role) => {
    await ctx.logService.send("roleCreate", {
      title: "🎭 Rol Oluşturuldu",
      description: `${role} oluşturuldu.`,
      asset: "log_pulse"
    });

    await ctx.guardService.handleRoleCreate(role);
  });

  ctx.client.on("roleDelete", async (role) => {
    await ctx.logService.send("roleDelete", {
      title: "🔥 Rol Silindi",
      description: `${role.name} silindi.`,
      asset: "log_pulse"
    });

    await ctx.guardService.handleRoleDelete(role);
  });

  ctx.client.on("channelUpdate", async (oldChannel, newChannel) => {
    await ctx.guardService.handleChannelUpdate(oldChannel, newChannel);
  });

  ctx.client.on("roleUpdate", async (oldRole, newRole) => {
    await ctx.guardService.handleRoleUpdate(oldRole, newRole);
  });
}
