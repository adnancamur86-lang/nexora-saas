import { ChannelType, PermissionFlagsBits } from "discord.js";

const SUPPORTED_CHANNEL_TYPES = new Set([
  ChannelType.GuildText,
  ChannelType.GuildAnnouncement,
  ChannelType.GuildVoice,
  ChannelType.GuildStageVoice,
  ChannelType.GuildForum,
  ChannelType.GuildMedia
]);

function sortedByPosition(items) {
  return [...items.values()].sort((a, b) => {
    const aPosition = a.rawPosition ?? a.position ?? 0;
    const bPosition = b.rawPosition ?? b.position ?? 0;
    return aPosition - bPosition;
  });
}

function hasManagePermission(member) {
  return Boolean(
    member?.permissions.has(PermissionFlagsBits.Administrator) ||
    member?.permissions.has(PermissionFlagsBits.ManageGuild)
  );
}

function matchingRoleByName(guild, sourceRole) {
  return guild.roles.cache.find((role) => role.name === sourceRole.name && !role.managed);
}

function matchingChannel(guild, sourceChannel, parentId = null) {
  return guild.channels.cache.find((channel) =>
    channel.name === sourceChannel.name &&
    channel.type === sourceChannel.type &&
    (parentId ? channel.parentId === parentId : !channel.parentId)
  );
}

function buildPermissionOverwrites(sourceGuild, targetGuild, roleMap, channel) {
  return channel.permissionOverwrites.cache
    .map((overwrite) => {
      const targetId = overwrite.id === sourceGuild.id
        ? targetGuild.roles.everyone.id
        : roleMap.get(overwrite.id);

      if (!targetId) return null;

      return {
        id: targetId,
        allow: overwrite.allow.bitfield,
        deny: overwrite.deny.bitfield
      };
    })
    .filter(Boolean);
}

function buildChannelOptions(sourceGuild, targetGuild, roleMap, channel, parentId) {
  const options = {
    name: channel.name,
    type: channel.type,
    parent: parentId ?? undefined,
    permissionOverwrites: buildPermissionOverwrites(sourceGuild, targetGuild, roleMap, channel),
    reason: "Shivers sablon kopyalama komutu"
  };

  if ("topic" in channel && channel.topic) options.topic = channel.topic;
  if ("nsfw" in channel) options.nsfw = channel.nsfw;
  if ("rateLimitPerUser" in channel) options.rateLimitPerUser = channel.rateLimitPerUser;
  if ("bitrate" in channel && channel.bitrate) {
    options.bitrate = Math.min(channel.bitrate, targetGuild.maximumBitrate ?? channel.bitrate);
  }
  if ("userLimit" in channel) options.userLimit = channel.userLimit;

  return options;
}

export class TemplateService {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async fetchBotGuild(guildId) {
    return this.ctx.client.guilds.cache.get(guildId)
      ?? await this.ctx.client.guilds.fetch(guildId).catch(() => null);
  }

  async copyGuildTemplate({ sourceGuildId, targetGuildId, actorId, onProgress }) {
    const sourceGuild = await this.fetchBotGuild(sourceGuildId);
    if (!sourceGuild) {
      return {
        ok: false,
        reason: "Kaynak sunucuyu goremedim. Bot kaynak sunucuda degilse Discord sadece sunucu ID ile sablon bilgisini vermez."
      };
    }

    const targetGuild = await this.fetchBotGuild(targetGuildId);
    if (!targetGuild) {
      return {
        ok: false,
        reason: "Hedef sunucuyu goremedim. Botun yapistirilacak sunucuda da olmasi gerekiyor."
      };
    }

    if (sourceGuild.id === targetGuild.id) {
      return { ok: false, reason: "Kaynak ve hedef sunucu ayni olamaz." };
    }

    await Promise.all([
      sourceGuild.roles.fetch().catch(() => null),
      targetGuild.roles.fetch().catch(() => null),
      sourceGuild.channels.fetch().catch(() => null),
      targetGuild.channels.fetch().catch(() => null)
    ]);

    const botMember = await targetGuild.members.fetchMe().catch(() => targetGuild.members.me);
    const missingBotPermissions = [];
    if (!botMember?.permissions.has(PermissionFlagsBits.ManageRoles)) missingBotPermissions.push("Rolleri Yonet");
    if (!botMember?.permissions.has(PermissionFlagsBits.ManageChannels)) missingBotPermissions.push("Kanallari Yonet");
    if (!botMember?.permissions.has(PermissionFlagsBits.ManageGuild)) missingBotPermissions.push("Sunucuyu Yonet");
    if (missingBotPermissions.length) {
      return {
        ok: false,
        reason: `Botun hedef sunucuda eksik yetkileri var: ${missingBotPermissions.join(", ")}.`
      };
    }

    const actorIsOwner = this.ctx.config.ownerIds.includes(actorId);
    const targetActor = await targetGuild.members.fetch(actorId).catch(() => null);
    if (!actorIsOwner && !hasManagePermission(targetActor)) {
      return {
        ok: false,
        reason: "Bu islemi yapmak icin yapistirilacak sunucuda Sunucuyu Yonet veya Administrator yetkin olmali."
      };
    }

    const roleMap = new Map([[sourceGuild.id, targetGuild.roles.everyone.id]]);
    const result = {
      ok: true,
      sourceName: sourceGuild.name,
      targetName: targetGuild.name,
      roles: { created: 0, reused: 0, failed: 0, skipped: 0 },
      categories: { created: 0, reused: 0, failed: 0 },
      channels: { created: 0, reused: 0, failed: 0, skipped: 0 }
    };

    await onProgress?.("Roller kopyalaniyor...");
    const sourceRoles = sortedByPosition(
      sourceGuild.roles.cache.filter((role) => role.id !== sourceGuild.id)
    );

    for (const sourceRole of sourceRoles) {
      if (sourceRole.managed) {
        result.roles.skipped += 1;
        continue;
      }

      const existing = matchingRoleByName(targetGuild, sourceRole);
      if (existing) {
        roleMap.set(sourceRole.id, existing.id);
        result.roles.reused += 1;
        continue;
      }

      const createdRole = await targetGuild.roles.create({
        name: sourceRole.name,
        color: sourceRole.color,
        hoist: sourceRole.hoist,
        mentionable: sourceRole.mentionable,
        permissions: sourceRole.permissions.bitfield,
        reason: "Shivers sablon kopyalama komutu"
      }).catch((error) => {
        this.ctx.logger?.warn(`Role copy failed (${sourceRole.name}): ${error?.message ?? error}`);
        return null;
      });

      if (createdRole) {
        roleMap.set(sourceRole.id, createdRole.id);
        result.roles.created += 1;
      } else {
        result.roles.failed += 1;
      }
    }

    await targetGuild.roles.fetch().catch(() => null);
    await onProgress?.("Kategoriler kopyalaniyor...");

    const categoryMap = new Map();
    const sourceCategories = sortedByPosition(
      sourceGuild.channels.cache.filter((channel) => channel.type === ChannelType.GuildCategory)
    );

    for (const sourceCategory of sourceCategories) {
      const existing = matchingChannel(targetGuild, sourceCategory);
      if (existing) {
        categoryMap.set(sourceCategory.id, existing.id);
        result.categories.reused += 1;
        continue;
      }

      const createdCategory = await targetGuild.channels.create({
        name: sourceCategory.name,
        type: ChannelType.GuildCategory,
        permissionOverwrites: buildPermissionOverwrites(sourceGuild, targetGuild, roleMap, sourceCategory),
        reason: "Shivers sablon kopyalama komutu"
      }).catch((error) => {
        this.ctx.logger?.warn(`Category copy failed (${sourceCategory.name}): ${error?.message ?? error}`);
        return null;
      });

      if (createdCategory) {
        categoryMap.set(sourceCategory.id, createdCategory.id);
        result.categories.created += 1;
        await createdCategory.setPosition(sourceCategory.rawPosition ?? sourceCategory.position).catch(() => null);
      } else {
        result.categories.failed += 1;
      }
    }

    await targetGuild.channels.fetch().catch(() => null);
    await onProgress?.("Kanallar kopyalaniyor...");

    const sourceChannels = sortedByPosition(
      sourceGuild.channels.cache.filter((channel) =>
        channel.type !== ChannelType.GuildCategory &&
        SUPPORTED_CHANNEL_TYPES.has(channel.type)
      )
    );

    for (const sourceChannel of sourceChannels) {
      const parentId = sourceChannel.parentId ? categoryMap.get(sourceChannel.parentId) : null;
      const existing = matchingChannel(targetGuild, sourceChannel, parentId);
      if (existing) {
        result.channels.reused += 1;
        continue;
      }

      const createdChannel = await targetGuild.channels.create(
        buildChannelOptions(sourceGuild, targetGuild, roleMap, sourceChannel, parentId)
      ).catch((error) => {
        this.ctx.logger?.warn(`Channel copy failed (${sourceChannel.name}): ${error?.message ?? error}`);
        return null;
      });

      if (createdChannel) {
        result.channels.created += 1;
        await createdChannel.setPosition(sourceChannel.rawPosition ?? sourceChannel.position).catch(() => null);
      } else {
        result.channels.failed += 1;
      }
    }

    result.channels.skipped = sourceGuild.channels.cache.filter((channel) =>
      channel.type !== ChannelType.GuildCategory &&
      !SUPPORTED_CHANNEL_TYPES.has(channel.type)
    ).size;

    return result;
  }
}
