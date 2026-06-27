import { ChannelType, PermissionsBitField } from "discord.js";
import { overwriteSummary } from "../utils.js";

function serializePermissionOverwrite(overwrite) {
  return {
    id: overwrite.id,
    type: overwrite.type,
    allow: overwrite.allow.toArray(),
    deny: overwrite.deny.toArray()
  };
}

function serializeChannel(channel) {
  return {
    id: channel.id,
    name: channel.name,
    type: channel.type,
    topic: "topic" in channel ? channel.topic : null,
    nsfw: "nsfw" in channel ? channel.nsfw : false,
    rateLimitPerUser: "rateLimitPerUser" in channel ? channel.rateLimitPerUser : 0,
    bitrate: "bitrate" in channel ? channel.bitrate : null,
    userLimit: "userLimit" in channel ? channel.userLimit : null,
    parentId: channel.parentId ?? null,
    position: channel.position ?? 0,
    permissionOverwrites: channel.permissionOverwrites.cache.map(serializePermissionOverwrite)
  };
}

function serializeRole(role) {
  return {
    id: role.id,
    name: role.name,
    color: role.color,
    hoist: role.hoist,
    mentionable: role.mentionable,
    permissions: role.permissions.toArray(),
    position: role.position
  };
}

function hydratePermissionOverwrites(guild, overwrites) {
  return overwrites
    .filter((overwrite) => guild.roles.cache.has(overwrite.id) || guild.members.cache.has(overwrite.id))
    .map((overwrite) => ({
      id: overwrite.id,
      allow: overwrite.allow,
      deny: overwrite.deny,
      type: overwrite.type
    }));
}

export class BackupService {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async snapshotGuild(guild, reason = "auto") {
    const snapshot = {
      id: `snapshot_${Date.now()}`,
      guildId: guild.id,
      reason,
      createdAt: new Date().toISOString(),
      roles: guild.roles.cache
        .filter((role) => role.id !== guild.id)
        .sort((left, right) => left.position - right.position)
        .map(serializeRole),
      channels: guild.channels.cache
        .sort((left, right) => left.position - right.position)
        .map(serializeChannel)
    };

    await this.ctx.store.push("backups.guildSnapshots", snapshot, 15);
    await this.ctx.logService.send("backup", {
      title: "Sunucu Snapshot Alindi",
      description: `Sebep: \`${reason}\``,
      fields: [
        { name: "Rol Sayisi", value: String(snapshot.roles.length), inline: true },
        { name: "Kanal Sayisi", value: String(snapshot.channels.length), inline: true }
      ],
      asset: "shield_spin"
    });

    return snapshot;
  }

  async archiveMessage(message) {
    if (!message.guild) {
      return;
    }

    const record = {
      id: message.id,
      authorId: message.author?.id ?? null,
      authorTag: message.author?.tag ?? "Bilinmiyor",
      authorBot: Boolean(message.author?.bot),
      content: message.content,
      attachments: [...message.attachments.values()].map((attachment) => attachment.url),
      embeds: message.embeds.map((embed) => embed.toJSON()),
      createdAt: message.createdAt.toISOString()
    };

    await this.ctx.store.update(
      `archives.messages.${message.channelId}`,
      (existing = []) => [...existing, record].slice(-250),
      []
    );
  }

  async captureChannelDelete(channel) {
    const snapshot = {
      ...serializeChannel(channel),
      createdAt: new Date().toISOString(),
      permissionSummary: overwriteSummary(channel.permissionOverwrites.cache.map((value) => value))
    };

    await this.ctx.store.push("backups.deletedChannels", snapshot, 25);
  }

  async captureRoleDelete(role) {
    const snapshot = {
      ...serializeRole(role),
      createdAt: new Date().toISOString()
    };

    await this.ctx.store.push("backups.deletedRoles", snapshot, 25);
  }

  getLastDeletedChannel(name = null) {
    const deleted = this.ctx.store.get("backups.deletedChannels", []);
    if (!name) {
      return deleted.at(-1) ?? null;
    }

    return [...deleted].reverse().find((entry) => entry.name === name) ?? null;
  }

  getLastDeletedRole(name = null) {
    const deleted = this.ctx.store.get("backups.deletedRoles", []);
    if (!name) {
      return deleted.at(-1) ?? null;
    }

    return [...deleted].reverse().find((entry) => entry.name === name) ?? null;
  }

  async restoreDeletedChannel(guild, snapshot = null) {
    const target = snapshot ?? this.getLastDeletedChannel();
    if (!target) {
      return null;
    }

    const channel = await guild.channels.create({
      name: target.name,
      type: target.type,
      topic: target.topic ?? undefined,
      nsfw: target.nsfw ?? undefined,
      rateLimitPerUser: target.rateLimitPerUser ?? undefined,
      bitrate: target.bitrate ?? undefined,
      userLimit: target.userLimit ?? undefined,
      parent: target.parentId ?? undefined,
      position: target.position ?? undefined,
      permissionOverwrites: hydratePermissionOverwrites(guild, target.permissionOverwrites ?? [])
    });

    await this.ctx.logService.send("backup", {
      title: "Silinen Kanal Geri Acildi",
      description: `${channel} kanali son snapshot'tan yeniden olusturuldu.`,
      fields: [
        { name: "Eski Ad", value: target.name, inline: true },
        { name: "Tip", value: String(target.type), inline: true }
      ],
      asset: "shield_spin"
    });

    return channel;
  }

  async restoreDeletedRole(guild, snapshot = null) {
    const target = snapshot ?? this.getLastDeletedRole();
    if (!target) {
      return null;
    }

    const role = await guild.roles.create({
      name: target.name,
      color: target.color,
      hoist: target.hoist,
      mentionable: target.mentionable,
      permissions: new PermissionsBitField(target.permissions ?? []),
      reason: "Guard rol geri yukleme"
    });

    await role.setPosition(target.position).catch(() => null);

    await this.ctx.logService.send("backup", {
      title: "Silinen Rol Geri Acildi",
      description: `${role} rolu son snapshot'tan yeniden olusturuldu.`,
      fields: [{ name: "Yetkiler", value: (target.permissions ?? []).join(", ") || "-", inline: false }],
      asset: "shield_spin"
    });

    return role;
  }

  async compareNewChannel(channel) {
    const deleted = this.getLastDeletedChannel(channel.name);
    if (!deleted || deleted.type !== channel.type) {
      return null;
    }

    await this.ctx.logService.send("channelCreate", {
      title: "Kanal Detay Karsilastirma",
      description: `${channel} kanali daha once silinen kayitla eslestirildi.`,
      fields: [
        { name: "Eski Yetkiler", value: deleted.permissionSummary || "-", inline: false },
        {
          name: "Yeni Yetkiler",
          value: overwriteSummary(channel.permissionOverwrites.cache.map((value) => value)) || "-",
          inline: false
        }
      ],
      asset: "shield_spin"
    });

    return deleted;
  }

  async compareNewRole(role) {
    const deleted = this.getLastDeletedRole(role.name);
    if (!deleted) {
      return null;
    }

    await this.ctx.logService.send("roleCreate", {
      title: "Rol Detay Karsilastirma",
      description: `${role} rolu daha once silinen kayitla eslestirildi.`,
      fields: [
        { name: "Eski Yetkiler", value: (deleted.permissions ?? []).join(", ") || "-", inline: false },
        { name: "Yeni Yetkiler", value: role.permissions.toArray().join(", ") || "-", inline: false }
      ],
      asset: "shield_spin"
    });

    return deleted;
  }
}
