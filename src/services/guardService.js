import {
  AuditLogEvent,
  ChannelType,
  PermissionFlagsBits,
  PermissionsBitField,
  time
} from "discord.js";
import { PROFANITY_WORDS } from "../constants.js";

function hasUrl(content) {
  return /(https?:\/\/|www\.|discord\.gg\/|discord\.com\/invite\/)/i.test(content);
}

export class GuardService {
  constructor(ctx) {
    this.ctx = ctx;
    this.spamTracker = new Map();
  }

  isTrusted(guild, userId) {
    if (!userId) {
      return false;
    }

    const guardList = this.ctx.store.get("settings.guardList", []);
    if (this.ctx.config.ownerIds.includes(userId) || guild.ownerId === userId || guardList.includes(userId)) {
      return true;
    }

    const member = guild.members.cache.get(userId);
    return member?.permissions.has(PermissionFlagsBits.Administrator) ?? false;
  }

  async addGuard(userId) {
    const current = this.ctx.store.get("settings.guardList", []);
    if (!current.includes(userId)) {
      await this.ctx.store.set("settings.guardList", [...current, userId]);
    }
  }

  async removeGuard(userId) {
    const current = this.ctx.store.get("settings.guardList", []);
    await this.ctx.store.set(
      "settings.guardList",
      current.filter((entry) => entry !== userId)
    );
  }

  listGuards() {
    return this.ctx.store.get("settings.guardList", []);
  }

  async fetchExecutor(guild, type) {
    const logs = await guild.fetchAuditLogs({ type, limit: 1 }).catch(() => null);
    return logs?.entries.first()?.executor ?? null;
  }

  async punishViolation(message, reason, type = "security", timeoutMs = 5 * 60 * 1000) {
    await message.delete().catch(() => null);

    if (message.member?.moderatable && timeoutMs > 0) {
      await message.member.timeout(timeoutMs, `Guard: ${reason}`).catch(() => null);
    }

    await this.ctx.logService.send(type, {
      title: "Guard Tetiklendi",
      description: `${message.author} kullanicisinin mesaji engellendi.`,
      fields: [
        { name: "Sebep", value: reason, inline: true },
        { name: "Kanal", value: `${message.channel}`, inline: true },
        { name: "Mesaj", value: message.content || "-", inline: false }
      ],
      asset: "shield_spin"
    });
  }

  async handleMessage(message) {
    if (!message.guild || message.author.bot || !message.member) {
      return;
    }

    if (this.isTrusted(message.guild, message.author.id)) {
      return;
    }

    const toggles = this.ctx.store.get("settings.featureToggles");
    const content = message.content.toLowerCase();

    if (toggles.antiLink && /(discord\.gg\/|discord\.com\/invite\/)/i.test(content)) {
      await this.punishViolation(message, "Discord davet linki tespit edildi.");
      return;
    }

    if (toggles.antiUrl && hasUrl(content)) {
      const allowed = this.ctx.store.get("settings.allowedInviteDomains", []);
      const isAllowed = allowed.some((domain) => content.includes(domain));
      if (!isAllowed) {
        await this.punishViolation(message, "Yetkisiz URL tespit edildi.");
        return;
      }
    }

    if (toggles.antiProfanity && PROFANITY_WORDS.some((word) => content.includes(word))) {
      await this.punishViolation(message, "Küfür filtresi mesajı yakaladı.", "security", 5 * 60 * 1000);
      await message.channel.send({ content: `${message.author}, Lütfen küfür etmeyiniz. Sunucu huzurunu bozmak yasaktır.` }).then(msg => {
          setTimeout(() => msg.delete().catch(() => null), 5000);
      });
      return;
    }

    if (toggles.antiSpam) {
      const history = this.spamTracker.get(message.author.id) ?? [];
      const next = [...history, Date.now()].filter((timestamp) => Date.now() - timestamp < 7000);
      this.spamTracker.set(message.author.id, next);

      if (next.length >= 5) {
        await this.punishViolation(message, "Spam filtresi mesaji yakaladi.", "security", 0);
      }
    }
  }

  async handleBotAdd(member) {
    if (!member.user.bot || !this.ctx.store.get("settings.featureToggles.botProtection")) {
      return;
    }

    const executor = await this.fetchExecutor(member.guild, AuditLogEvent.BotAdd);
    if (executor && this.isTrusted(member.guild, executor.id)) {
      return;
    }

    await member.ban({ reason: "Yetkisiz bot ekleme korumasi" }).catch(() => null);
    await this.ctx.logService.send("guard", {
      title: "Yetkisiz Bot Eklendi",
      description: `${member.user.tag} boti sunucudan uzaklastirildi.`,
      fields: [{ name: "Ekleyen", value: executor ? `${executor.tag}` : "Bilinmiyor" }],
      asset: "ban_alert"
    });
  }

  async handleChannelCreate(channel) {
    if (!channel.guild || !this.ctx.store.get("settings.featureToggles.channelProtection")) {
      return;
    }

    await this.ctx.backupService.compareNewChannel(channel);
    const executor = await this.fetchExecutor(channel.guild, AuditLogEvent.ChannelCreate);
    if (!executor || this.isTrusted(channel.guild, executor.id)) {
      return;
    }

    await channel.delete("Yetkisiz kanal acma korumasi").catch(() => null);
    await this.ctx.logService.send("guard", {
      title: "Yetkisiz Kanal Acildi",
      description: `${executor} kullanicisinin actigi ${channel.name} kanali silindi.`,
      asset: "shield_spin"
    });
  }

  async handleChannelDelete(channel) {
    if (!channel.guild) {
      return;
    }

    await this.ctx.backupService.captureChannelDelete(channel);

    if (!this.ctx.store.get("settings.featureToggles.channelProtection")) {
      return;
    }

    const executor = await this.fetchExecutor(channel.guild, AuditLogEvent.ChannelDelete);
    if (!executor || this.isTrusted(channel.guild, executor.id)) {
      return;
    }

    await this.ctx.backupService.restoreDeletedChannel(channel.guild);
    await this.ctx.logService.send("guard", {
      title: "Yetkisiz Kanal Silindi",
      description: `${executor} kullanicisi ${channel.name} kanalini sildi, bot geri acti.`,
      asset: "shield_spin"
    });
  }

  async handleChannelUpdate(oldChannel, newChannel) {
    if (!newChannel.guild || !this.ctx.store.get("settings.featureToggles.channelProtection")) {
      return;
    }

    const executor = await this.fetchExecutor(newChannel.guild, AuditLogEvent.ChannelUpdate);
    if (!executor || this.isTrusted(newChannel.guild, executor.id)) {
      return;
    }

    if ("setName" in newChannel && oldChannel.name !== newChannel.name) {
      await newChannel.setName(oldChannel.name).catch(() => null);
    }

    if ("setTopic" in newChannel && oldChannel.topic !== newChannel.topic) {
      await newChannel.setTopic(oldChannel.topic ?? null).catch(() => null);
    }

    if ("setRateLimitPerUser" in newChannel && oldChannel.rateLimitPerUser !== newChannel.rateLimitPerUser) {
      await newChannel.setRateLimitPerUser(oldChannel.rateLimitPerUser ?? 0).catch(() => null);
    }

    if ("setParent" in newChannel && oldChannel.parentId !== newChannel.parentId) {
      await newChannel.setParent(oldChannel.parentId ?? null).catch(() => null);
    }

    await newChannel.permissionOverwrites.set(oldChannel.permissionOverwrites.cache).catch(() => null);

    await this.ctx.logService.send("guard", {
      title: "Yetkisiz Kanal Guncellemesi",
      description: `${executor} tarafindan yapilan kanal degisikligi geri alindi.`,
      fields: [{ name: "Kanal", value: `${newChannel}`, inline: true }],
      asset: "shield_spin"
    });
  }

  async handleRoleCreate(role) {
    if (!this.ctx.store.get("settings.featureToggles.roleProtection")) {
      return;
    }

    await this.ctx.backupService.compareNewRole(role);
    const executor = await this.fetchExecutor(role.guild, AuditLogEvent.RoleCreate);
    if (!executor || this.isTrusted(role.guild, executor.id)) {
      return;
    }

    await role.delete("Yetkisiz rol acma korumasi").catch(() => null);
    await this.ctx.logService.send("guard", {
      title: "Yetkisiz Rol Acildi",
      description: `${executor} tarafindan olusturulan ${role.name} rolu silindi.`,
      asset: "shield_spin"
    });
  }

  async handleRoleDelete(role) {
    await this.ctx.backupService.captureRoleDelete(role);

    if (!this.ctx.store.get("settings.featureToggles.roleProtection")) {
      return;
    }

    const executor = await this.fetchExecutor(role.guild, AuditLogEvent.RoleDelete);
    if (!executor || this.isTrusted(role.guild, executor.id)) {
      return;
    }

    await this.ctx.backupService.restoreDeletedRole(role.guild);
    await this.ctx.logService.send("guard", {
      title: "Yetkisiz Rol Silindi",
      description: `${executor} tarafindan silinen ${role.name} rolu geri acildi.`,
      asset: "shield_spin"
    });
  }

  async handleRoleUpdate(oldRole, newRole) {
    if (!this.ctx.store.get("settings.featureToggles.roleProtection")) {
      return;
    }

    const executor = await this.fetchExecutor(newRole.guild, AuditLogEvent.RoleUpdate);
    if (!executor || this.isTrusted(newRole.guild, executor.id)) {
      return;
    }

    await newRole.edit({
      name: oldRole.name,
      color: oldRole.color,
      hoist: oldRole.hoist,
      mentionable: oldRole.mentionable,
      permissions: oldRole.permissions
    }).catch(() => null);

    await this.ctx.logService.send("guard", {
      title: "Yetkisiz Rol Guncellemesi",
      description: `${executor} tarafindan yapilan rol degisikligi geri alindi.`,
      fields: [
        { name: "Rol", value: `${newRole}`, inline: true },
        { name: "Eski Yetkiler", value: oldRole.permissions.toArray().join(", ") || "-", inline: false }
      ],
      asset: "shield_spin"
    });
  }

  async handleGuildMemberAdd(member) {
    if (member.user.bot) {
      await this.handleBotAdd(member);
    }
  }
}
