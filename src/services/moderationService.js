import {
  ActionRowBuilder,
  AuditLogEvent,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  PermissionFlagsBits,
  time
} from "discord.js";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { createEmbed, embedTitleWithEmoji } from "../embeds.js";
import { emojiMarkup, buttonEmoji } from "../emojis.js";
import { nowIso, toDisplayDate, truncate } from "../utils.js";
import { EMOJI_ALIASES } from "../constants.js";

function nextDecay(days) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

function penaltyId() {
  return `penalty_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function getEmoji(client, assetKey) {
  const names = EMOJI_ALIASES[assetKey] || [];
  const emoji = client.emojis.cache.find(e => names.includes(e.name));
  return emoji ? `<:${emoji.name}:${emoji.id}>` : null;
}

async function resolveExecutorTag(guild, executorId) {
  if (!executorId) {
    return "Bilinmiyor";
  }

  const member = await guild.members.fetch(executorId).catch(() => null);
  return member?.user.tag ?? executorId;
}

export class ModerationService {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async incrementStat(userId, key, amount = 1) {
    const current = this.ctx.store.get(`stats.user.${userId}.${key}`, 0);
    await this.ctx.store.set(`stats.user.${userId}.${key}`, current + amount);
    return current + amount;
  }

  async recordRoleHistory({ guild, userId, roleId, roleName, action, executorId, source = "Bilinmiyor" }) {
    const entry = {
      id: `role_${Date.now()}_${roleId}`,
      userId,
      roleId,
      roleName,
      action,
      executorId,
      source,
      createdAt: nowIso()
    };
    await this.ctx.store.push(`moderation.roleHistory.${userId}`, entry, 150);
    await this.incrementStat(executorId ?? userId, action === "add" ? "roleGive" : "roleTake");

    await this.ctx.logService.send("roleHistory", {
      title: action === "add" ? "Rol Verildi" : "Rol Alindi",
      description: `<@${userId}> kullanicisinda rol degisikligi kaydedildi.`,
      fields: [
        { name: "Rol", value: `<@&${roleId}>`, inline: true },
        { name: "Kaynak", value: source, inline: true },
        { name: "Yapan", value: executorId ? `<@${executorId}>` : "Bilinmiyor", inline: true }
      ],
      asset: "role_mark"
    });
  }

  getRoleHistory(userId) {
    return this.ctx.store.get(`moderation.roleHistory.${userId}`, []);
  }

  getRoleMembers(role) {
    return [...role.members.values()];
  }

  getRoleStats(role) {
    const members = this.getRoleMembers(role);
    const voiceCount = members.filter((member) => member.voice.channel).length;
    const onlineCount = members.filter((member) => member.presence?.status && member.presence.status !== "offline").length;
    const botCount = members.filter((member) => member.user.bot).length;
    return {
      memberCount: members.length,
      voiceCount,
      onlineCount,
      offlineCount: members.length - onlineCount,
      botCount,
      humanCount: members.length - botCount
    };
  }

  summarizeKeyPermissions(role) {
    const labels = {
      Administrator: "Yönetici",
      ManageGuild: "Sunucuyu Yönet",
      ManageRoles: "Rolleri Yönet",
      ManageChannels: "Kanaları Yönet",
      BanMembers: "Üyeleri Yasakla",
      KickMembers: "Üyeleri At",
      ManageMessages: "Mesajları Yönet",
      MentionEveryone: "@everyone Etiketle",
      ModerateMembers: "Üyeleri Sustur",
      ManageNicknames: "Takma Adları Yönet"
    };
    const found = role.permissions.toArray()
      .filter((perm) => labels[perm])
      .map((perm) => labels[perm]);
    return found.length ? found.join(", ") : "Özel yetki yok";
  }

  async roleInfoExport(guild, role, mode) {
    const members = this.getRoleMembers(role);

    if (mode === "ids") {
      return members.map((member) => member.id).join("\n") || "Kayıt yok.";
    }

    if (mode === "tags") {
      return members.map((member) => member.toString()).join(", ") || "Kayıt yok.";
    }

    if (mode === "names") {
      return members.map((member) => member.displayName).join("\n") || "Kayıt yok.";
    }

    if (mode === "voice") {
      return members
        .filter((member) => member.voice.channel)
        .map((member) => `${member.displayName} → 🔊 ${member.voice.channel?.name}`)
        .join("\n") || "Seste üye yok.";
    }

    if (mode === "online") {
      return members
        .filter((member) => member.presence?.status && member.presence.status !== "offline")
        .map((member) => `${member.displayName} (${member.presence.status})`)
        .join("\n") || "Çevrimiçi üye yok.";
    }

    if (mode === "offline") {
      return members
        .filter((member) => !member.presence?.status || member.presence.status === "offline")
        .map((member) => member.displayName)
        .join("\n") || "Çevrimiçi üye yok.";
    }

    if (mode === "bots") {
      return members
        .filter((member) => member.user.bot)
        .map((member) => `${member.displayName} - ${member.id}`)
        .join("\n") || "Bu rolde bot yok.";
    }

    return members.map((member) => `${member.displayName} - ${member.id}`).join("\n") || "Kayıt yok.";
  }

  roleInfoModeLabel(mode) {
    return {
      members: "Roldeki Kişiler",
      ids: "ID Listesi",
      tags: "Etiket Listesi",
      names: "İsim Listesi",
      voice: "Seste Olanlar",
      online: "Çevrimiçi Üyeler",
      offline: "Çevrimdışı Üyeler",
      bots: "Botlar"
    }[mode] ?? mode;
  }

  buildRoleInfoEmbed(ctx, role, executor, team = null) {
    const stats = this.getRoleStats(role);
    const colorHex = role.color || ctx.store.get("settings.theme.accent", 0x1f6feb);

    const fields = [
      { name: "Rol", value: `<@&${role.id}>`, inline: true },
      { name: "ID", value: `\`${role.id}\``, inline: true },
      { name: "Sıra", value: String(role.position), inline: true },
      { name: "Üye Sayısı", value: String(stats.memberCount), inline: true },
      { name: "Seste", value: String(stats.voiceCount), inline: true },
      { name: "Çevrimiçi", value: String(stats.onlineCount), inline: true },
      { name: "İnsan / Bot", value: `${stats.humanCount} / ${stats.botCount}`, inline: true },
      { name: "Renk", value: `\`${role.hexColor}\``, inline: true },
      { name: "Ayrı Gösterim", value: role.hoist ? "✅ Evet" : "❌ Hayır", inline: true },
      { name: "Etiketlenebilir", value: role.mentionable ? "✅ Evet" : "❌ Hayır", inline: true },
      { name: "Oluşturulma", value: toDisplayDate(role.createdAt), inline: false },
      { name: "Önemli Yetkiler", value: truncate(this.summarizeKeyPermissions(role), 1024), inline: false }
    ];

    if (team) {
      fields.unshift(
        { name: "Ekip", value: `**${team.name}** (\`${team.id}\`)`, inline: true },
        { name: "Ekip Kanalı", value: `<#${team.channelId}>`, inline: true },
        {
          name: "Ekip Boss",
          value: team.members.boss.length ? team.members.boss.map((id) => `<@${id}>`).join(", ") : "Yok",
          inline: false
        }
      );
    }

    return createEmbed(
      ctx,
      embedTitleWithEmoji(ctx, "role_mark", `${role.name} Rol Bilgisi`),
      team
        ? `Aşağıdaki menüden **${role.name}** rolüne ait filtrelenmiş listeleri kanala gönderebilirsiniz.`
        : "Aşağıdaki menüden filtrelenmiş üye listelerini kanala gönderebilirsiniz.",
      {
        asset: "role_mark",
        color: colorHex,
        fields,
        customFooter: `2014 Kingdom | Rol Bilgi • ${executor.tag} tarafından istedi`
      }
    );
  }

  buildRoleListPayload(ctx, role, mode, executor, text) {
    const label = this.roleInfoModeLabel(mode);
    const stats = this.getRoleStats(role);
    const emptyMessages = ["Kayıt yok.", "Seste üye yok.", "Çevrimiçi üye yok.", "Çevrimdışı üye yok.", "Bu rolde bot yok."];
    const isEmpty = emptyMessages.includes(text);
    const count = isEmpty
      ? 0
      : mode === "tags"
        ? text.split(", ").filter(Boolean).length
        : text.split("\n").filter(Boolean).length;
    const header = `<@&${role.id}> **${role.name}** — ${label}`;

    const summaryEmbed = createEmbed(
      ctx,
      embedTitleWithEmoji(ctx, "stats_mark", label),
      truncate(text, 4000),
      {
        asset: "stats_mark",
        color: role.color || ctx.store.get("settings.theme.accent", 0x1f6feb),
        fields: [
          { name: "Toplam", value: String(count || stats.memberCount), inline: true },
          { name: "Rol Üyesi", value: String(stats.memberCount), inline: true },
          { name: "İsteyen", value: `<@${executor.id}>`, inline: true }
        ],
        customFooter: `2014 Kingdom | Rol Listesi`
      }
    );

    const useFile = mode === "ids" || mode === "names" || mode === "tags" || text.length > 1900;
    if (useFile) {
      const attachment = new AttachmentBuilder(Buffer.from(text, "utf8"), { name: `${role.name}-${mode}.txt` });
      summaryEmbed.setDescription(`Liste dosya olarak eklendi. (**${count || stats.memberCount}** kayıt)`);
      return { content: header, embeds: [summaryEmbed], files: [attachment] };
    }

    if (text.length <= 4000) {
      return { content: header, embeds: [summaryEmbed] };
    }

    const attachment = new AttachmentBuilder(Buffer.from(text, "utf8"), { name: `${role.name}-${mode}.txt` });
    summaryEmbed.setDescription(`Liste çok uzun olduğu için dosya olarak eklendi.`);
    return { content: header, embeds: [summaryEmbed], files: [attachment] };
  }

  getRoleOverview(role) {
    const stats = this.getRoleStats(role);
    return {
      id: role.id,
      name: role.name,
      color: role.hexColor,
      createdAt: role.createdAt?.toISOString() ?? null,
      permissions: role.permissions.toArray(),
      memberCount: stats.memberCount,
      ...stats
    };
  }

  findTeamByRoleId(roleId) {
    const allTeams = this.ctx.store.get("teamsById", {});
    return Object.values(allTeams).find((team) => team.roleId === roleId) ?? null;
  }

  async updateWarningRole(guild, userId) {
    const warningRoleId = this.ctx.store.get("settings.warningRoleId");
    if (!warningRoleId) {
      return;
    }

    const threshold = this.ctx.store.get("settings.warningSystem.roleThreshold", 1);
    const total = this.ctx.store.get(`moderation.warningTotals.${userId}.total`, 0);
    const member = await guild.members.fetch(userId).catch(() => null);
    const role = guild.roles.cache.get(warningRoleId);
    if (!member || !role) {
      return;
    }

    if (total >= threshold) {
      await member.roles.add(role).catch(() => null);
    } else {
      await member.roles.remove(role).catch(() => null);
    }
  }

  async addWarning(guild, member, amount, reason, executorId) {
    const key = `moderation.warningTotals.${member.id}`;
    const current = this.ctx.store.get(key, { total: 0, nextDecayAt: null });
    const next = {
      total: current.total + amount,
      nextDecayAt: current.nextDecayAt ?? nextDecay(this.ctx.store.get("settings.warningSystem.decayIntervalDays", 7)),
      updatedAt: nowIso()
    };
    await this.ctx.store.set(key, next);
    await this.ctx.store.push(
      "moderation.warnings",
      {
        id: penaltyId(),
        userId: member.id,
        executorId,
        amount,
        totalAfter: next.total,
        reason,
        createdAt: nowIso()
      },
      1000
    );
    await this.incrementStat(executorId, "warningGive", amount);
    await this.updateWarningRole(guild, member.id);

    await this.ctx.logService.send("penalty", {
      title: "Uyari Verildi",
      description: `${member} kullanicisina ${amount} uyari verildi.`,
      fields: [
        { name: "Toplam Uyari", value: String(next.total), inline: true },
        { name: "Sebep", value: reason, inline: false },
        { name: "Ceza Veren", value: executorId ? `<@${executorId}>` : "Bilinmiyor", inline: true }
      ],
      asset: "warning_blink"
    });

    return next;
  }

  async removeWarning(guild, member, amount, executorId) {
    const key = `moderation.warningTotals.${member.id}`;
    const current = this.ctx.store.get(key, { total: 0, nextDecayAt: null });
    const total = Math.max(0, current.total - amount);
    const next = {
      total,
      nextDecayAt: total > 0 ? current.nextDecayAt ?? nextDecay(this.ctx.store.get("settings.warningSystem.decayIntervalDays", 7)) : null,
      updatedAt: nowIso()
    };
    await this.ctx.store.set(key, next);
    await this.ctx.store.push(
      "moderation.warningRemovals",
      {
        id: penaltyId(),
        userId: member.id,
        executorId,
        amount,
        totalAfter: total,
        createdAt: nowIso()
      },
      500
    );
    await this.incrementStat(executorId, "warningRemove", amount);
    await this.updateWarningRole(guild, member.id);

    await this.ctx.logService.send("penalty", {
      title: "Uyari Silindi",
      description: `${member} kullanicisindan ${amount} uyari silindi.`,
      fields: [
        { name: "Kalan Uyari", value: String(total), inline: true },
        { name: "Silen", value: executorId ? `<@${executorId}>` : "Bilinmiyor", inline: true }
      ],
      asset: "warning_blink"
    });

    return next;
  }

  async decayWarnings(guild) {
    const totals = this.ctx.store.get("moderation.warningTotals", {});
    const days = this.ctx.store.get("settings.warningSystem.decayIntervalDays", 7);
    let changed = 0;

    for (const [userId, value] of Object.entries(totals)) {
      if (!value?.total || !value.nextDecayAt || new Date(value.nextDecayAt).getTime() > Date.now()) {
        continue;
      }

      const total = Math.max(0, value.total - 1);
      await this.ctx.store.set(`moderation.warningTotals.${userId}`, {
        total,
        nextDecayAt: total > 0 ? nextDecay(days) : null,
        updatedAt: nowIso()
      });
      await this.updateWarningRole(guild, userId);
      changed += 1;

      await this.ctx.logService.send("penalty", {
        title: "Uyari Zaman Asimi",
        description: `<@${userId}> kullanicisinin uyarisi otomatik azaltildi.`,
        fields: [{ name: "Guncel Uyari", value: String(total), inline: true }],
        asset: "warning_blink"
      });
    }

    return changed;
  }

  getActivePenalty(userId, type) {
    return this.ctx.store
      .get("moderation.penalties", [])
      .find((entry) => entry.userId === userId && entry.type === type && entry.active);
  }

  async pushPenalty(record) {
    await this.ctx.store.push("moderation.penalties", record, 1500);
    return record;
  }

  async addBan(guild, target, executorId, reason, permanent = false) {
    const existing = this.getActivePenalty(target.id, permanent ? "permaban" : "ban");
    if (existing) {
      return existing;
    }

    const record = {
      id: penaltyId(),
      type: permanent ? "permaban" : "ban",
      userId: target.id,
      executorId,
      reason,
      active: true,
      expiresAt: null,
      createdAt: nowIso()
    };

    // DM'yi ban işleminden önce dene (eğer kullanıcı banlanırsa DM kapatılabilir)
    // DM'i arka planda gönder, ban işleğini bloklama
    setImmediate(async () => {
      try {
        const timestamp = Math.floor(Date.now() / 1000);
        const banEmoji = emojiMarkup(this.ctx, "ban_alert") || "🚫";
        const userEmoji = emojiMarkup(this.ctx, "ban_mark") || "👤";
        const staffEmoji = emojiMarkup(this.ctx, "staff_tools") || "🤖";
        const reasonEmoji = emojiMarkup(this.ctx, "warning_mark") || "⚠️";

        this.ctx.logger?.info(`Attempting pre-ban DM to ${target.id}`);
        const dmUser = await this.ctx.client.users.fetch(target.id).catch(() => null);
        const dmTarget = dmUser ?? (target.user ?? target);

        if (dmTarget?.send) {
          const banEmbed = new EmbedBuilder()
            .setColor("#e74c3c")
            .setTitle(`${banEmoji} Ban Bildirimi`)
            .setDescription(`<@${executorId}> tarafından <t:${timestamp}:R> sunucudan yasaklandınız.`)
            .addFields(
              { name: `${banEmoji} Ceza Türü`, value: "`BAN`", inline: true },
              { name: `${userEmoji} Yasaklanan`, value: `${dmTarget.tag ?? `<@${target.id}>`}`, inline: true },
              { name: `${staffEmoji} Yasaklayan`, value: `<@${executorId}>`, inline: true },
              { name: `${reasonEmoji} Sebep`, value: `\`\`\`${reason}\`\`\`` }
            )
            .setFooter({ text: "2014 Kingdom | Ceza Sistemi.", iconURL: this.ctx.client.user.displayAvatarURL() });

          try {
            let dmChannel;
            try { dmChannel = await dmTarget.createDM?.(); } catch { dmChannel = null; }
            if (dmChannel) await dmChannel.send({ embeds: [banEmbed] });
            else await dmTarget.send({ embeds: [banEmbed] });
            this.ctx.logger?.info(`Pre-ban DM sent to ${target.id}`);
          } catch (dmErr) {
            this.ctx.logger?.warn(`Pre-ban DM failed for ${target.id}: ${dmErr?.message ?? dmErr}`);
          }
        }
      } catch (err) {
        this.ctx.logger?.warn(`Pre-ban DM attempt error for ${target.id}: ${err?.message ?? err}`);
      }
    });

    await this.pushPenalty(record);
    await guild.members.ban(target.id, { reason }).catch(() => null);
    await this.incrementStat(executorId, permanent ? "permaban" : "ban");

    await this.ctx.logService.send("penalty", {
      title: permanent ? "Kalici Ban" : "Ban",
      description: `${target} sunucudan yasaklandi.`,
      fields: [
        { name: "Ceza ID", value: record.id, inline: true },
        { name: "Sebep", value: reason, inline: false },
        { name: "Yasaklayan", value: executorId ? `<@${executorId}>` : "Bilinmeyen Yetkili", inline: true }
      ],
      asset: "ban_alert"
    });

    // Özel Ban Logu (1484173996168708257) - GÖRSELDEKİ STİL
    const logChannel = guild.channels.cache.get("1484173996168708257");
    if (logChannel) {
      const timestamp = Math.floor(Date.now() / 1000);
      const shortId = record.id.split("_").pop().toUpperCase();

      const banEmoji = emojiMarkup(this.ctx, "ban_alert") || "🚫";
      const userEmoji = emojiMarkup(this.ctx, "role_mark") || "👤";
      const staffEmoji = emojiMarkup(this.ctx, "staff_tools") || "🤖";
      const reasonEmoji = emojiMarkup(this.ctx, "warning_mark") || "⚠️";

      const embed = new EmbedBuilder()
        .setColor("#1a1a1a")
        .setAuthor({
          name: guild.name,
          iconURL: "https://cdn.discordapp.com/attachments/1517323948012867670/1520500797576843468/image.png?ex=6a416c37&is=6a401ab7&hm=6674548ecb866ccdaacd19348bfe13a0c38b6575e669d62b9c4db21c91f3b707&"
        })
        .setThumbnail(target.displayAvatarURL ? target.displayAvatarURL({ dynamic: true }) : undefined)
        .setDescription(`${banEmoji} <@${executorId}> tarafından bir kişi sunucuda <t:${timestamp}:R> yasaklandı.`)
        .addFields(
          { name: `${banEmoji} Ceza Türü:`, value: "`BAN`" },
          { name: `${userEmoji} Yasaklanan:`, value: `<@${target.id}>` },
          { name: `${staffEmoji} Yasaklayan:`, value: `<@${executorId}>` },
          { name: `${reasonEmoji} Sebep:`, value: `\`\`\`${reason}\`\`\`` }
        )
        .setFooter({ text: "2014 Kingdom | Ceza Sistemi.", iconURL: this.ctx.client.user.displayAvatarURL() });

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`penalty_info_${record.id}`)
          .setLabel(`Ceza ID: #${shortId}`)
          .setStyle(ButtonStyle.Secondary)
          .setEmoji(buttonEmoji(this.ctx, "ban_alert") || "🚫")
          .setDisabled(true)
      );

      await logChannel.send({ embeds: [embed], components: [row] }).catch(() => null);
    }

    return record;
  }

  async removeBan(guild, userId, executorId, note = "", type = "ban") {
    const penalties = this.ctx.store.get("moderation.penalties", []);
    const perm = penalties.find((entry) => entry.userId === userId && entry.type === "permaban" && entry.active);
    if (type === "ban" && perm) {
      return { blockedByPermanent: true, penalty: perm };
    }

    let updated = null;
    const next = penalties.map((entry) => {
      if (entry.userId === userId && entry.type === type && entry.active) {
        updated = {
          ...entry,
          active: false,
          removedBy: executorId,
          removedAt: nowIso(),
          note
        };
        return updated;
      }
      return entry;
    });
    await this.ctx.store.set("moderation.penalties", next);
    await guild.bans.remove(userId, note || "Ceza kaldirildi").catch(() => null);
    await this.incrementStat(executorId, type === "permaban" ? "unpermaban" : "unban");

    await this.ctx.logService.send("penalty", {
      title: type === "permaban" ? "Kalici Yasak Kaldirildi" : "Unban",
      description: `<@${userId}> kullanicisinin cezasi kaldirildi.`,
      fields: [{ name: "Kaldiran", value: executorId ? `<@${executorId}>` : "Bilinmiyor", inline: true }],
      asset: "reopen_orbit"
    });

    return { blockedByPermanent: false, penalty: updated };
  }

  async addMute(guild, member, durationMs, executorId, reason) {
    const record = {
      id: penaltyId(),
      type: "mute",
      userId: member.id,
      executorId,
      reason,
      active: true,
      expiresAt: new Date(Date.now() + durationMs).toISOString(),
      createdAt: nowIso()
    };
    await this.pushPenalty(record);
    await member.timeout(durationMs, reason).catch(() => null);
    await this.incrementStat(executorId, "mute");

    await this.ctx.logService.send("penalty", {
      title: "Mute Uygulandi",
      description: `${member} kullanicisina susturma uygulandi.`,
      fields: [
        { name: "Ceza ID", value: record.id, inline: true },
        { name: "Bitis", value: toDisplayDate(record.expiresAt), inline: true },
        { name: "Sebep", value: reason, inline: false }
      ],
      asset: "mute_wave"
    });

    return record;
  }

  async removeMute(guild, userId, executorId, note = "Mute kaldirildi") {
    const penalties = this.ctx.store.get("moderation.penalties", []);
    let updated = null;
    const next = penalties.map((entry) => {
      if (entry.userId === userId && entry.type === "mute" && entry.active) {
        updated = { ...entry, active: false, removedBy: executorId, removedAt: nowIso(), note };
        return updated;
      }
      return entry;
    });
    await this.ctx.store.set("moderation.penalties", next);
    const member = await guild.members.fetch(userId).catch(() => null);
    if (member?.isCommunicationDisabled()) {
      await member.timeout(null, note).catch(() => null);
    }

    await this.incrementStat(executorId, "unmute");
    await this.ctx.logService.send("penalty", {
      title: "Mute Kaldirildi",
      description: `<@${userId}> kullanicisindaki susturma kaldirildi.`,
      fields: [{ name: "Kaldiran", value: executorId ? `<@${executorId}>` : "Bilinmiyor", inline: true }],
      asset: "reopen_orbit"
    });

    return updated;
  }

  async addWhitelistPenalty(guild, userId, durationMs, executorId, reason) {
    const existing = this.getActivePenalty(userId, "whitelist_ceza");
    if (existing) {
      return existing;
    }

    const member = await guild.members.fetch(userId).catch(() => null);
    if (!member) {
      throw new Error("Uye bulunamadi.");
    }

    const removedRoles = [
      this.ctx.store.get("settings.whitelistRoleId"),
      this.ctx.store.get("settings.characterApprovalRoleId")
    ].filter(Boolean);
    for (const roleId of removedRoles) {
      const role = guild.roles.cache.get(roleId);
      if (role) {
        await member.roles.remove(role).catch(() => null);
      }
    }

    const penaltyRoleId = this.ctx.store.get("settings.whitelistPenaltyRoleId");
    const penaltyRole = penaltyRoleId ? guild.roles.cache.get(penaltyRoleId) : null;
    if (penaltyRole) {
      await member.roles.add(penaltyRole).catch(() => null);
    }

    const record = {
      id: penaltyId(),
      type: "whitelist_ceza",
      userId,
      executorId,
      reason,
      removedRoles,
      active: true,
      expiresAt: new Date(Date.now() + durationMs).toISOString(),
      createdAt: nowIso()
    };
    await this.pushPenalty(record);
    await this.incrementStat(executorId, "whitelistPenalty");

    await this.ctx.logService.send("penalty", {
      title: "Whitelist Cezasi",
      description: `${member} kullanicisina whitelist cezasi verildi.`,
      fields: [
        { name: "Bitis", value: toDisplayDate(record.expiresAt), inline: true },
        { name: "Sebep", value: reason, inline: false }
      ],
      asset: "warning_blink"
    });

    return record;
  }

  async expireTimedPenalties(guild) {
    const penalties = this.ctx.store.get("moderation.penalties", []);
    let changed = 0;
    const next = [];

    for (const entry of penalties) {
      if (!entry.active || !entry.expiresAt || new Date(entry.expiresAt).getTime() > Date.now()) {
        next.push(entry);
        continue;
      }

      const updated = {
        ...entry,
        active: false,
        expiredAt: nowIso()
      };
      next.push(updated);
      changed += 1;

      if (entry.type === "mute") {
        const member = await guild.members.fetch(entry.userId).catch(() => null);
        if (member?.isCommunicationDisabled()) {
          await member.timeout(null, "Mute suresi doldu").catch(() => null);
        }
      }

      if (entry.type === "whitelist_ceza") {
        const member = await guild.members.fetch(entry.userId).catch(() => null);
        if (member) {
          for (const roleId of entry.removedRoles ?? []) {
            const role = guild.roles.cache.get(roleId);
            if (role) {
              await member.roles.add(role).catch(() => null);
            }
          }

          const penaltyRoleId = this.ctx.store.get("settings.whitelistPenaltyRoleId");
          const penaltyRole = penaltyRoleId ? guild.roles.cache.get(penaltyRoleId) : null;
          if (penaltyRole) {
            await member.roles.remove(penaltyRole).catch(() => null);
          }
        }
      }

      await this.ctx.logService.send("penalty", {
        title: "Zaman Asimli Ceza Bitti",
        description: `<@${entry.userId}> kullanicisinin ${entry.type} cezasi sona erdi.`,
        fields: [{ name: "Ceza ID", value: entry.id, inline: true }],
        asset: "reopen_orbit"
      });
    }

    await this.ctx.store.set("moderation.penalties", next);
    return changed;
  }

  async handleMemberJoin(member) {
    const permaban = this.getActivePenalty(member.id, "permaban");
    if (permaban && this.ctx.store.get("settings.featureToggles.autoRebanPermanent")) {
      await member.ban({ reason: "Permaban listesinde oldugu icin otomatik tekrar banlandi." }).catch(() => null);
      await this.ctx.logService.send("kswasted", {
        title: "Permaban - Otomatik Yeniden Ban",
        description: `${member.user.tag} permaban listesinde oldugu icin yeniden banlandi.`,
        fields: [{ name: "Eski Ceza ID", value: permaban.id, inline: true }],
        asset: "ban_alert"
      });
      return;
    }

    if (this.ctx.store.get("settings.featureToggles.autoRestoreWarningRole")) {
      await this.updateWarningRole(member.guild, member.id);
    }
  }

  async buildStatsCanvas(member) {
    const stats = this.ctx.store.get(`stats.user.${member.id}`, {});
    const canvas = createCanvas(900, 520);
    const context = canvas.getContext("2d");

    context.fillStyle = "#24162c";
    context.fillRect(0, 0, canvas.width, canvas.height);

    context.fillStyle = "#34213d";
    context.fillRect(32, 32, 836, 456);

    context.fillStyle = "#6c5ce7";
    context.fillRect(32, 32, 10, 456);

    context.fillStyle = "#ffffff";
    context.font = "700 34px Sans";
    context.fillText(`${member.displayName} - Toplam Istatistikler`, 76, 90);

    const avatar = await loadImage(member.displayAvatarURL({ extension: "png", size: 256 }));
    context.save();
    context.beginPath();
    context.arc(128, 172, 56, 0, Math.PI * 2);
    context.clip();
    context.drawImage(avatar, 72, 116, 112, 112);
    context.restore();

    const lines = [
      ["Kayit", stats.records ?? 0],
      ["Ticket", stats.ticketOpen ?? 0],
      ["WL Ceza", stats.whitelistPenalty ?? 0],
      ["Uyari", stats.warningGive ?? 0],
      ["Isim Degistirme", stats.rename ?? 0],
      ["Ban", stats.ban ?? 0],
      ["Unban", stats.unban ?? 0],
      ["Rol Verme", stats.roleGive ?? 0],
      ["Rol Alma", stats.roleTake ?? 0],
      ["Destek", stats.supportGiven ?? 0]
    ];

    context.font = "600 22px Sans";
    context.fillStyle = "#d7c9ea";
    let y = 290;
    for (const [label, value] of lines) {
      context.fillText(label, 76, y);
      context.fillText(String(value), 720, y);
      context.fillStyle = "#4b3655";
      context.fillRect(72, y + 8, 720, 2);
      context.fillStyle = "#d7c9ea";
      y += 34;
    }

    return canvas.encode("png");
  }

  async sendStatsCard(interaction, member) {
    const buffer = await this.buildStatsCanvas(member);
    const attachment = new AttachmentBuilder(buffer, { name: "stats-card.png" });
    await interaction.reply({
      files: [attachment],
      embeds: [
        createEmbed(
          this.ctx,
          embedTitleWithEmoji(this.ctx, "stats_chart", `${member.displayName} - Toplam`),
          "Canvas istatistik karti hazirlandi.",
          {
            asset: "stats_chart",
            image: "attachment://stats-card.png"
          }
        )
      ],
      flags: 64
    });
  }

  async fetchRoleExecutor(guild) {
    const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberRoleUpdate, limit: 1 }).catch(() => null);
    return logs?.entries.first()?.executor ?? null;
  }
}
