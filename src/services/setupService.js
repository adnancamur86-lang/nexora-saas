import { ChannelType, ComponentType, MessageFlags, PermissionFlagsBits } from "discord.js";
import { LOG_STRUCTURE } from "../constants.js";
import { createEmbed, embedTitleWithEmoji } from "../embeds.js";

function findCategory(guild, name) {
  return guild.channels.cache.find((channel) => channel.type === ChannelType.GuildCategory && channel.name.toLowerCase() === name.toLowerCase()) ?? null;
}

function findTextChannel(guild, parentId, name) {
  return guild.channels.cache.find(
    (channel) => channel.type === ChannelType.GuildText && channel.parentId === parentId && channel.name.toLowerCase() === name.toLowerCase()
  ) ?? null;
}

export class SetupService {
  constructor(ctx) {
    this.ctx = ctx;
  }

  isOwner(userId) {
    return this.ctx.config.ownerIds.includes(userId) || this.ctx.store.get("settings.botOwnerIds", []).includes(userId);
  }

  async ensureLogStructure(guild) {
    const created = [];
    // Kanalları ve rolleri tam olarak fetch et
    await guild.channels.fetch().catch(() => null);
    await guild.roles.fetch().catch(() => null);

    for (const group of Object.values(LOG_STRUCTURE)) {
      let category = findCategory(guild, group.category);
      const staffRoleId = this.ctx.store.get("settings.staffRoleId");
      const seniorStaffRoleId = this.ctx.store.get("settings.seniorStaffRoleId");
      const ownerRoleId = this.ctx.store.get("settings.ownerRoleId");
      const guardRoleId = this.ctx.store.get("settings.guardRoleId");

      const overwrites = [
        {
          id: guild.id, // @everyone için guild.id kullanımı daha garantidir
          deny: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory],
          type: 0 // Role
        }
      ];

      const allowRoles = [staffRoleId, seniorStaffRoleId, ownerRoleId, guardRoleId].filter(Boolean);
      for (const roleId of allowRoles) {
        const role = guild.roles.cache.get(roleId);
        if (role) {
          overwrites.push({
            id: role.id,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages],
            type: 0 // Role
          });
        } else {
          this.ctx.logger.warn(`Atlanan rol (bulunamadı): ${roleId}`);
        }
      }

      this.ctx.logger.info(`Log yapilandirmasi hazirlaniyor: ${group.category} (Izin verilen rol sayisi: ${overwrites.length - 1})`);

      if (!category) {
        try {
          category = await guild.channels.create({
            name: group.category,
            type: ChannelType.GuildCategory,
            permissionOverwrites: overwrites
          });
          created.push(`Yeni Kategori: ${group.category}`);
        } catch (err) {
          this.ctx.logger.error(`Kategori olusturulamadi (${group.category}): ${err.message}`);
          continue;
        }
      } else {
        // Mevcut kategorinin yetkilerini guncelle
        try {
          await category.permissionOverwrites.set(overwrites);
          this.ctx.logger.info(`Kategori izinleri guncellendi: ${category.name}`);
          created.push(`Güncellendi (Kategori): ${category.name}`);
        } catch (err) {
          this.ctx.logger.error(`Kategori izinleri guncellenemedi (${category.name}): ${err.message}`);
        }
      }

      for (const channelDef of group.channels) {
        let channel = this.ctx.store.get(`settings.logChannels.${channelDef.key}`)
          ? guild.channels.cache.get(this.ctx.store.get(`settings.logChannels.${channelDef.key}`))
          : null;

        if (!channel) {
          channel = findTextChannel(guild, category.id, channelDef.name);
        }

        if (!channel) {
          try {
            channel = await guild.channels.create({
              name: channelDef.name,
              type: ChannelType.GuildText,
              parent: category.id,
              permissionOverwrites: overwrites
            });
            created.push(`Yeni Log: ${channelDef.name}`);
          } catch (err) {
            this.ctx.logger.error(`Kanal olusturulamadi (${channelDef.name}): ${err.message}`);
            continue;
          }
        } else {
          // Mevcut kanalin yetkilerini guncelle
          try {
            // Once kategoriye tasi (eger degilse)
            if (channel.parentId !== category.id) {
              await channel.setParent(category.id, { lockPermissions: false });
            }
            
            // Yetkileri uygula
            await channel.permissionOverwrites.set(overwrites);
            
            // Kategoriyle senkronize et (garanti olsun)
            await channel.lockPermissions().catch(() => null);
            
            created.push(`Güncellendi (Log): ${channel.name}`);
          } catch (err) {
            this.ctx.logger.error(`Kanal izinleri guncellenemedi (${channel.name}): ${err.message}`);
          }
        }

        await this.ctx.store.set(`settings.logChannels.${channelDef.key}`, channel.id);
      }
    }

    return created;
  }

  async ensureStatusPanel(channel) {
    const messageId = this.ctx.store.get("settings.setupMessages.statusPanelMessageId");
    const existing = messageId ? await channel.messages.fetch(messageId).catch(() => null) : null;
    if (existing) {
      return existing;
    }

    const message = await channel.send({
      embeds: [
        createEmbed(
          this.ctx,
          embedTitleWithEmoji(this.ctx, "status_live", `${this.ctx.store.get("settings.theme.brandName")} | Sunucu Sistemi`),
          "Aktif, bakim ve restart komutlari bu paneli gunceller.",
          {
            asset: "status_live",
            image: this.ctx.store.get("settings.theme.panelImageUrl") ?? null
          }
        )
      ]
    });

    await this.ctx.store.set("settings.setupMessages.statusPanelMessageId", message.id);
    return message;
  }

  async ensureTicketPanel(channel) {
    const messageId = this.ctx.store.get("settings.setupMessages.ticketPanelMessageId");
    let existing = messageId ? await channel.messages.fetch(messageId).catch(() => null) : null;
    
    // Eğer store'da yoksa veya silindiyse, kanalın son mesajlarına bak (mükerrer gönderimi önlemek için)
    if (!existing) {
      const messages = await channel.messages.fetch({ limit: 20 });
      existing = messages.find((m) => {
        if (m.author.id !== this.ctx.client.user.id) return false;
        if (m.flags.has(MessageFlags.IsComponentsV2)) {
          return m.components.some((component) => component.type === ComponentType.Container);
        }
        return m.embeds.length > 0 && m.embeds[0].title?.includes("Satış Sistemi");
      });
    }

    if (existing) {
      await this.ctx.store.set("settings.setupMessages.ticketPanelMessageId", existing.id);
      return existing;
    }

    await this.ctx.ticketService.sendPanel(channel);
    const messages = await channel.messages.fetch({ limit: 1 });
    const last = messages.first();
    if (last) {
      await this.ctx.store.set("settings.setupMessages.ticketPanelMessageId", last.id);
    }

    return last ?? null;
  }

  async ensureWaitPanel(channel) {
    const messageId = this.ctx.store.get("settings.setupMessages.waitPanelMessageId");
    const existing = messageId ? await channel.messages.fetch(messageId).catch(() => null) : null;
    if (existing) {
      return existing;
    }

    const message = await this.ctx.voiceService.sendWaitPanel(channel);
    await this.ctx.store.set("settings.setupMessages.waitPanelMessageId", message.id);
    return message;
  }

  async runFullSetup(guild) {
    const created = await this.ensureLogStructure(guild);

    const statusChannelId = this.ctx.store.get("settings.statusChannelId");
    const waitPanelChannelId = this.ctx.store.get("settings.supportNotifyChannelId") ?? statusChannelId;
    const ticketPanelChannelId = this.ctx.store.get("settings.ticketSystem.panelChannelId");

    if (statusChannelId) {
      const channel = guild.channels.cache.get(statusChannelId);
      if (channel?.isTextBased()) {
        await this.ensureStatusPanel(channel);
      }
    }

    if (ticketPanelChannelId) {
      const channel = guild.channels.cache.get(ticketPanelChannelId);
      if (channel?.isTextBased()) {
        await this.ensureTicketPanel(channel);
      }
    }

    if (waitPanelChannelId) {
      const channel = guild.channels.cache.get(waitPanelChannelId);
      if (channel?.isTextBased()) {
        await this.ensureWaitPanel(channel);
      }
    }

    return created;
  }
}
