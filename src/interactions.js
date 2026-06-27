import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  RoleSelectMenuBuilder,
  TextInputStyle,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  UserSelectMenuBuilder
} from "discord.js";
import { createEmbed, embedTitleWithEmoji } from "./embeds.js";
import { isStaff, buildRoleInfoComponents } from "./commands/index.js";
import { findEmojiRecord } from "./emojis.js";
import { PermissionFlagsBits } from "discord.js";


async function applyWhitelistRole(ctx, guild, userId, grant) {
  const roleId = ctx.store.get("settings.whitelistRoleId") ?? ctx.store.get("settings.autoRoleId");
  if (!roleId) return;
  const member = await guild.members.fetch(userId).catch(() => null);
  const role = guild.roles.cache.get(roleId);
  if (!member || !role) return;
  if (grant) await member.roles.add(role).catch(() => null);
  else await member.roles.remove(role).catch(() => null);
}

const teamRankLabels = { boss: "Ekip Boss", secog: "Ekip Sec-OGler", member: "Uyeler" };
const icRejectReasons = {
  uygunsuz: "Uygunsuz Isim",
  unlu: "Unlu Ismi",
  blacklist: "Blacklist Isim",
  ozel: "Ozel Sebep",
  reddet: "Reddedildi"
};

function parseUserId(input) {
  const value = input.trim().replace(/[<@!>]/g, "");
  return /^\d{16,22}$/.test(value) ? value : null;
}

function cleanLogValue(value) {
  return String(value ?? "")
    .replace(/\u001b\[[0-9;]*m/g, "")
    .replace(/```(?:ansi)?/gi, "")
    .replace(/```/g, "")
    .trim();
}

function requestedNameFromMessage(message) {
  const fields = message?.embeds?.flatMap((embed) => embed.fields ?? []) ?? [];
  const nameField = fields.find((field) => /isim|ic/i.test(cleanLogValue(field.name))) ?? fields[1];
  const fieldValue = cleanLogValue(nameField?.value);
  if (fieldValue) return fieldValue;

  const content = cleanLogValue(message?.content);
  const line = content
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .find((entry) => /^(ic|isim|talep edilen isim)\s*:/i.test(entry));

  return line?.replace(/^(ic|isim|talep edilen isim)\s*:\s*/i, "").trim() || null;
}

async function sendIcNameDecisionLog(ctx, interaction, { targetId, targetMember, name, approved, reason }) {
  const targetMention = targetMember ? `${targetMember}` : `<@${targetId}>`;
  const targetLabel = targetMember ? `${targetMember.user.tag} (${targetMember.id})` : targetId;
  await ctx.logService.send("icname", {
    title: approved ? "IC Isim Onaylandi" : "IC Isim Reddedildi",
    description: `${targetMention} IC isim talebi ${approved ? "onaylandi" : "reddedildi"}.`,
    executor: `${interaction.user}`,
    resultHeader: approved ? "Onay Verildi" : "Red Verildi",
    resultText: approved ? "isim onayini kayda aldım" : "isim reddini kayda aldım",
    diffSign: approved ? "+" : "-",
    fields: [
      { name: "Islem Yapan", value: `${interaction.user.tag} (${interaction.user.id})`, inline: false },
      { name: "Kullanici", value: targetLabel, inline: false },
      { name: "Talep Edilen Isim", value: name || "Bilinmiyor", inline: false },
      ...(reason ? [{ name: "Red Sebebi", value: reason, inline: false }] : []),
      { name: "Kanal", value: `${interaction.channel ?? "Bilinmiyor"}`, inline: true }
    ],
    asset: "log_pulse"
  }).catch(() => null);
}

export async function handleComponentInteraction(ctx, interaction) {
  if (interaction.isButton() && interaction.customId === 'btn_mulakat_cagir') {
      const mulakatKanalId = ctx.store.get("settings.supportWaitingChannelId") ?? "1484173989711908956";
      const embed = new EmbedBuilder()
          .setColor("#58b9d6")
          .setAuthor({ name: interaction.user.tag, iconURL: interaction.user.displayAvatarURL() })
          .setTitle("2014 kingdom BİLDİRİM SİSTEMİ") 
          .setDescription(`**Yetkililere bildirimin gönderildi!**\n\n--> 🔊 | 🟢 <#${mulakatKanalId}>`)
          .setFooter({ text: `2014 kingdom | Mülakat Sistemi.` })
          .setTimestamp();
      await interaction.channel.send({ content: `@everyone | ${interaction.user} kullanıcısı mülakat için butona bastı!` }).catch(() => null);
      return await interaction.reply({ embeds: [embed] });
  }

  if (interaction.isButton() && interaction.customId === 'wh_kayit_baslat') {
    return handleForm(ctx, interaction);
  }

  if (interaction.isButton()) {
    const [scope, action, arg1, arg2] = interaction.customId.split(":");
    
    // Giveaway join button handler
    if (interaction.customId.startsWith("giveaway_join_")) {
      const messageId = interaction.customId.replace("giveaway_join_", "");
      const giveaway = ctx.store.get(`giveaways.${messageId}`);
      
      if (!giveaway || giveaway.ended) {
        return interaction.reply({ content: "Çekiliş bulunamadı veya zaten bitti.", flags: 64 });
      }
      
      if (Date.now() > giveaway.endTime) {
        return interaction.reply({ content: "Çekiliş zaten bitti.", flags: 64 });
      }
      
      // Check role requirement
      if (giveaway.requiredRole) {
        const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
        if (!member || !member.roles.cache.has(giveaway.requiredRole)) {
          return interaction.reply({ content: "Bu çekilişe katılmak için gerekli role sahip değilsiniz.", flags: 64 });
        }
      }
      
      // Add or remove participant
      const participants = giveaway.participants || [];
      const participantIndex = participants.indexOf(interaction.user.id);
      
      if (participantIndex === -1) {
        participants.push(interaction.user.id);
        await interaction.reply({ content: "✅ Çekilişe katıldınız!", flags: 64 });
      } else {
        participants.splice(participantIndex, 1);
        await interaction.reply({ content: "❌ Çekilişten ayrıldınız.", flags: 64 });
      }
      
      giveaway.participants = participants;
      ctx.store.set(`giveaways.${messageId}`, giveaway);
      
      // Update embed with participant count
      const message = await interaction.channel.messages.fetch(messageId).catch(() => null);
      if (message && message.embeds[0]) {
        const embed = EmbedBuilder.from(message.embeds[0]);
        const participantField = embed.data.fields?.find(f => f.name === "👥 Katılımcı Sayısı");
        if (participantField) {
          participantField.value = `${participants.length}`;
          await message.edit({ embeds: [embed] }).catch(() => null);
        }
      }
      
      return;
    }
    
    if (scope === "ticket") {
      if (action === "claim") {
        if (!isStaff(ctx, interaction.member)) return interaction.reply({ content: "Yetkiniz yok.", flags: 64 });
        await ctx.ticketService.claimTicket(arg1, interaction.user);
        return interaction.reply({ content: `Ticket ${interaction.user} tarafindan sahiplenildi.` });
      }
      if (action === "close") {
        await ctx.ticketService.closeTicket(arg1, interaction.member);
        return interaction.reply({ content: "Ticket kapatiliyor..." });
      }
      if (action === "addtoteam") {
        if (!isStaff(ctx, interaction.member)) return interaction.reply({ content: "Yetkiniz yok.", flags: 64 });
        const ticket = ctx.ticketService.getTicket(arg1);
        if (!ticket) return interaction.reply({ content: "Ticket bulunamadı.", flags: 64 });
        
        const roleId = "1515666897478352976";
        const member = await interaction.guild.members.fetch(ticket.memberId).catch(() => null);
        if (!member) return interaction.reply({ content: "Kullanıcı bulunamadı.", flags: 64 });
        
        const role = interaction.guild.roles.cache.get(roleId);
        if (!role) return interaction.reply({ content: "Rol bulunamadı.", flags: 64 });
        
        await member.roles.add(role).catch(() => null);
        return interaction.reply({ content: `${member} kullanıcısına ${role} rolü verildi.` });
      }
    }
    if (scope === "mute" && action === "remove") {
      if (!isStaff(ctx, interaction.member)) return interaction.reply({ content: "Yetkiniz yok.", flags: 64 });
      await ctx.moderationService.removeMute(interaction.guild, arg1, interaction.user.id, "Buton ile kaldirildi");
      return interaction.reply({ content: `<@${arg1}> icin susturma kaldirildi.` });
    }
    if (scope === "icapprove") {
      if (!isStaff(ctx, interaction.member)) return interaction.reply({ content: "Yetkiniz yok.", flags: 64 });
      await interaction.deferReply({ flags: 64 });
      
      const targetId = arg1;
      const targetMember = await interaction.guild.members.fetch(targetId).catch(() => null);
      
      const parts = interaction.customId.split(":");
      let name = parts.slice(3).join(":") || requestedNameFromMessage(interaction.message) || arg2 || "Isim Soyisim";
      
      if (action === "onayla") {
        name = name.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
        if (name.length > 32) name = name.slice(0, 32);
        
        if (targetMember) {
          const me = interaction.guild.members.me;
          const rId = ctx.store.get("settings.characterApprovalRoleId");
          if (rId) await targetMember.roles.add(rId).catch(err => ctx.logger.error(`Rol verme hatasi: ${err.message}`));
          
          if (!me.permissions.has(PermissionFlagsBits.ManageNicknames)) {
            return interaction.followUp({ content: "⚠️ Botun **'Kullanıcı Adlarını Yönet'** yetkisi kapalı! Lütfen yetki verin.", flags: 64 });
          }

          if (targetMember.id === interaction.guild.ownerId) {
            return interaction.followUp({ content: "⚠️ Bu kullanıcı **Sunucu Sahibi**. Discord kuralları gereği botlar sunucu sahibinin ismini değiştiremez.", flags: 64 });
          }

          if (targetMember.roles.highest.position >= me.roles.highest.position) {
            return interaction.followUp({ content: "⚠️ Bu kullanıcının rolü botun rolünden **üstte veya eşit**. Lütfen botun rolünü roller kısmında en üste taşıyın!", flags: 64 });
          }

          await targetMember.setNickname(name).catch(err => {
            ctx.logger.error(`Nickname degistirme hatasi (${targetMember.user.tag}): ${err.message}`);
            interaction.followUp({ content: `⚠️ Beklenmedik hata: **${err.message}**`, flags: 64 }).catch(() => null);
          });
        }
        const approvalMsg = await interaction.message.edit({ content: `${interaction.user} Tarafından **İsminiz onaylandı.**`, embeds: [], components: [] }).catch(() => null);
        if (approvalMsg) {
          const onayEmoji = findEmojiRecord(ctx, "status_live") ?? findEmojiRecord(ctx, "whitelist_flash");
          const emojiId = onayEmoji?.id ?? "1502733914639175691";
          await approvalMsg.react(emojiId).catch(() => null);
          
          const refId = interaction.message.reference?.messageId;
          if (refId) {
            const refMsg = await interaction.channel.messages.fetch(refId).catch(() => null);
            if (refMsg) await refMsg.react(emojiId).catch(() => null);
          }
          await sendIcNameDecisionLog(ctx, interaction, {
            targetId,
            targetMember,
            name,
            approved: true
          });
        }
        return interaction.editReply({ content: `İsim onaylandı: **${name}**` });
      } else {
        await sendIcNameDecisionLog(ctx, interaction, {
          targetId,
          targetMember,
          name: name === "Isim Soyisim" ? null : name,
          approved: false,
          reason: icRejectReasons[action] ?? "Reddedildi"
        });
        await interaction.message.edit({ content: `${interaction.user} Tarafından **İsminiz Reddedildi.**`, embeds: [], components: [] }).catch(() => null);
        return interaction.editReply({ content: "İsim reddedildi." });
      }
    }
    if (scope === "team") {
      if (action === "add") {
        const select = new UserSelectMenuBuilder()
          .setCustomId(`team:select:${arg1}:${arg2}`)
          .setPlaceholder("Eklenecek üyeyi seçin")
          .setMaxValues(1);
        const row = new ActionRowBuilder().addComponents(select);
        return interaction.reply({ content: `**${teamRankLabels[arg2] || arg2}** eklemek için bir üye seçin:`, components: [row], flags: 64 });
      }
    }
    if (scope === "roleinfo" && action === "refresh") {
      if (!isStaff(ctx, interaction.member)) return interaction.reply({ content: "Yetkiniz yok.", flags: 64 });
      const role = interaction.guild.roles.cache.get(arg1);
      if (!role) return interaction.reply({ content: "Rol bulunamadı.", flags: 64 });
      const team = ctx.moderationService.findTeamByRoleId(role.id);
      await interaction.update({
        content: team ? `<@&${role.id}> **${team.name}** ekip rol bilgisi` : `<@&${role.id}> rol bilgisi`,
        embeds: [ctx.moderationService.buildRoleInfoEmbed(ctx, role, interaction.user, team)],
        components: buildRoleInfoComponents(ctx, role.id)
      });
      return interaction.followUp({ content: "🔄 Rol bilgisi güncellendi.", flags: 64 });
    }
  }

  if (interaction.isUserSelectMenu()) {
    const [scope, action, arg1, arg2] = interaction.customId.split(":");
    if (scope === "team" && action === "select") {
      await interaction.deferReply({ flags: 64 });
      const userId = interaction.values[0];
      const result = await ctx.teamService.addMemberToTeam(interaction.guild, arg1, userId, arg2);
      if (!result.success) return interaction.editReply({ content: result.message });
      return interaction.editReply({ content: `${result.member} başarıyla **${teamRankLabels[arg2] || arg2}** olarak eklendi.` });
    }
  }

  if (interaction.isStringSelectMenu()) {
    const [scope, arg1] = interaction.customId.split(":");
    if (scope === "roleinfo") {
      if (!isStaff(ctx, interaction.member)) return interaction.reply({ content: "Yetkiniz yok.", flags: 64 });
      const role = interaction.guild.roles.cache.get(arg1);
      if (!role) return interaction.reply({ content: "Rol bulunamadı.", flags: 64 });
      const mode = interaction.values[0];
      const text = await ctx.moderationService.roleInfoExport(interaction.guild, role, mode);
      const payload = ctx.moderationService.buildRoleListPayload(ctx, role, mode, interaction.user, text);
      await interaction.channel.send(payload);
      const label = ctx.moderationService.roleInfoModeLabel(mode);
      return interaction.reply({ content: `✅ **${role.name}** — ${label} kanala gönderildi.`, flags: 64 });
    }

    if (scope === "ticketmenu") {
      const category = interaction.values[0];
      if (category === "reset") return interaction.deferUpdate();
      const result = await ctx.ticketService.createTicket(
        interaction.guild,
        interaction.member,
        category,
        "Menü üzerinden açıldı",
        interaction.user
      );
      if (result.alreadyOpen) {
        return interaction.reply({ content: `Zaten açık bir talebiniz bulunuyor: <#${result.ticket.channelId}>`, flags: 64 });
      }
      return interaction.reply({ content: `Talebiniz oluşturuldu: <#${result.channel.id}>`, flags: 64 });
    }

    if (interaction.customId === "server_status_update") {
      if (!isStaff(ctx, interaction.member)) return interaction.reply({ content: "Yetkiniz yok.", flags: 64 });
      const mode = interaction.values[0];
      
      let message = "Sunucu Aktif!";
      let gifKey = "activeGifUrl";
      let asset = "status_live";

      if (mode === "bakim") {
        message = "Sunucu bakıma alınmıştır.";
        gifKey = "maintenanceGifUrl";
        asset = "status_maintenance";
      } else if (mode === "restart") {
        message = "Sunucuya restart atılacaktır.";
        gifKey = "restartGifUrl";
        asset = "status_restart";
      }

      ctx.store.set("settings.serverStatus.mode", mode);
      ctx.store.set("settings.serverStatus.message", message);
      await ctx.store.save();

      const channelId = ctx.store.get("settings.statusChannelId");
      if (channelId) {
        const channel = interaction.guild.channels.cache.get(channelId);
        if (channel) {
          const messageId = ctx.store.get("settings.setupMessages.statusPanelMessageId");
          if (messageId) {
            const panelMessage = await channel.messages.fetch(messageId).catch(() => null);
            if (panelMessage) {
              const embed = createEmbed(ctx, `Sunucu Durumu: ${mode.toUpperCase()}`, message, {
                asset,
                image: ctx.store.get(`settings.theme.${gifKey}`)
              });
              await panelMessage.edit({ embeds: [embed] }).catch(() => null);
            }
          }
        }
      }
      return interaction.reply({ content: `✅ Panel başarıyla güncellendi: **${mode.toUpperCase()}**`, flags: 64 });
    }

    if (interaction.customId === "setup_channels") {
      if (!isStaff(ctx, interaction.member)) return interaction.reply({ content: "Yetkiniz yok.", flags: 64 });
      await interaction.deferReply({ flags: 64 });
      const created = await ctx.setupService.ensureLogStructure(interaction.guild);
      return interaction.editReply({ content: `✅ Log yapısı kontrol edildi/oluşturuldu:\n${created.length ? created.join("\n") : "Değişiklik yapılmadı."}` });
    }
  }

  if (interaction.isModalSubmit()) {
    const [scope, type] = interaction.customId.split(":");
    
    if (interaction.customId.startsWith("mesaj_modal_")) {
      const parts = interaction.customId.split("_");
      const channelId = parts[2];
      const isEmbed = parts[3] === "1";
      const icerik = interaction.fields.getTextInputValue("icerik");

      const channel = await ctx.client.channels.fetch(channelId).catch(() => null);
      if (!channel || !channel.isTextBased()) {
        return interaction.reply({ content: "Kanal bulunamadı.", flags: 64 });
      }

      try {
        if (isEmbed) {
          const embedObj = new EmbedBuilder()
            .setDescription(icerik)
            .setColor("#5865f2")
            .setFooter({ text: "2014 kingdom | Mesaj Sistemi" });
          await channel.send({ embeds: [embedObj] });
        } else {
          await channel.send(icerik);
        }
        return interaction.reply({ content: "✅ Mesaj gönderildi!", flags: 64 });
      } catch (error) {
        return interaction.reply({ content: "❌ Mesaj gönderilemedi.", flags: 64 });
      }
    }
    
    if (scope === "form") {
      if (type === "character") {
        const ic = interaction.fields.getTextInputValue("ic");
        await ctx.logService.send("application", {
          title: "Karakter Onay Talebi",
          description: `${interaction.user} karakter onayi icin basvurdu.`,
          fields: [{ name: "IC", value: ic, inline: true }],
          asset: "ticket_wave",
          components: [new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`icapprove:onayla:${interaction.user.id}:${ic}`).setLabel("Onayla").setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId(`icapprove:reddet:${interaction.user.id}`).setLabel("Reddet").setStyle(ButtonStyle.Danger)
          )]
        });
        return interaction.reply({ content: "Başvurunuz yetkililere iletildi.", flags: 64 });
      }
    }
  }

  return interaction.reply({ content: "Etkileşim işlenemedi.", flags: 64 }).catch(() => null);
}

async function handleForm(ctx, interaction) {
  const name = interaction.commandName || (interaction.isButton() ? "karakter-onay-form" : null);
  if (name === "karakter-onay-form") {
    const modal = new ModalBuilder()
      .setCustomId("form:character")
      .setTitle("Karakter Onay Formu")
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId("ic")
            .setLabel("Karakter Ad Soyad")
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
        )
      );
    return interaction.showModal(modal);
  }
}
