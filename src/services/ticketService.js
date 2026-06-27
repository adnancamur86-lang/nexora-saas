import fs from "node:fs/promises";
import path from "node:path";
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ComponentType,
  ContainerBuilder,
  EmbedBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  time
} from "discord.js";
import { PANEL_PRESETS, TICKET_TYPES } from "../constants.js";
import { createEmbed } from "../embeds.js";
import { buttonEmoji, emojiMarkup } from "../emojis.js";
import { ensureDir, randomId, safeChannelName, toDisplayDate, truncate } from "../utils.js";

// --- TICKET AYARLARI (GÖRSEL) ---
const TICKET_PANEL_BANNER_FILE = "ticket-panel-banner.png";
const TICKET_PANEL_THUMB_FILE = "ticket-panel-thumb.png";

const DEFAULT_TICKET_THUMBNAIL = "https://cdn.discordapp.com/attachments/1517323948012867670/1520500797576843468/image.png?ex=6a416c37&is=6a401ab7&hm=6674548ecb866ccdaacd19348bfe13a0c38b6575e669d62b9c4db21c91f3b707&";

function resolveMenuEmoji(ctx, type) {
  const emojiObj = buttonEmoji(ctx, type.emoji);
  if (emojiObj) return emojiObj;
  if (type.rawEmoji) return type.rawEmoji;
  return null;
}

function transcriptDir(rootDir) {
  return path.join(rootDir, "data", "runtime", "transcripts");
}

function escapeHtml(input) {
  return String(input ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function rows(ctx, ticket, options = {}) {
  const playerCloseDisabled = Boolean(ticket.playerClosedAt) || Boolean(options.disablePlayerClose);
  
  const closeEmoji = buttonEmoji(ctx, "ticket_close");
  const reopenEmoji = buttonEmoji(ctx, "ticket_reopen");
  
  const playerCloseButton = new ButtonBuilder()
    .setCustomId(`ticket:playerclose:${ticket.id}`)
    .setLabel("Oyuncu - Kapat")
    .setStyle(ButtonStyle.Danger)
    .setDisabled(playerCloseDisabled);
  if (closeEmoji) playerCloseButton.setEmoji(closeEmoji);
  
  const addToTeamButton = new ButtonBuilder()
    .setCustomId(`ticket:addtoteam:${ticket.id}`)
    .setLabel("Ekibe Al")
    .setStyle(ButtonStyle.Success);
  
  const ticketCloseButton = new ButtonBuilder()
    .setCustomId(`ticket:close:${ticket.id}`)
    .setLabel("Ticket Kapat")
    .setStyle(ButtonStyle.Secondary);
  if (closeEmoji) ticketCloseButton.setEmoji(closeEmoji);
  
  const mainRow = new ActionRowBuilder().addComponents(playerCloseButton, addToTeamButton, ticketCloseButton);
  
  let reopenRow = null;
  if (ticket.status === "hidden") {
    const reopenButton = new ButtonBuilder()
      .setCustomId(`ticket:reopen:${ticket.id}`)
      .setLabel("Ticketi Geri Ac")
      .setStyle(ButtonStyle.Success)
      .setDisabled(Boolean(ticket.reopenedAt));
    if (reopenEmoji) reopenButton.setEmoji(reopenEmoji);
    reopenRow = new ActionRowBuilder().addComponents(reopenButton);
  }
  
  return reopenRow ? [mainRow, reopenRow] : [mainRow];
}

export class TicketService {
  constructor(ctx) {
    this.ctx = ctx;
  }

  buildPresetMenu(preset) {
    const options = (PANEL_PRESETS[preset] ?? PANEL_PRESETS.applications ?? [])
      .map((typeName) => TICKET_TYPES[typeName])
      .filter(Boolean)
      .map((type) => {
        const emoji = resolveMenuEmoji(this.ctx, type);
        const option = {
          label: truncate(type.label, 100),
          description: truncate(type.description ?? "Ticket olustur.", 100),
          value: type.key
        };
        if (emoji) option.emoji = emoji;
        return option;
      });

    const resetEmoji = buttonEmoji(this.ctx, "ticket_reset");
    const resetOption = {
      label: "Seçenek Sıfırla",
      description: "Seçenekleri Sıfırlamanıza Yarar.",
      value: "reset"
    };
    if (resetEmoji) resetOption.emoji = resetEmoji;
    options.push(resetOption);

    return new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`ticketmenu:${preset}`)
        .setPlaceholder("Ticket Açmak İçin Kategori Seçiniz")
        .addOptions(options)
    );
  }

  buildPanelContainer(preset, visuals) {
    const titleEmoji = emojiMarkup(this.ctx, "ticket_donate");
    const accentColor = this.ctx.store.get("settings.theme.accent", 0x5865f2);
    const container = new ContainerBuilder()
      .setAccentColor(accentColor)
      .addTextDisplayComponents((text) =>
        text.setContent(
          `${titleEmoji ? `${titleEmoji} ` : ""}**ekip başvuru Sistemi**\nBaşvuru oluşturmak için aşağıdaki menüden size uygun olan kategoriyi seçiniz.`
        )
      );

    if (visuals.image) {
      container.addMediaGalleryComponents((gallery) =>
        gallery.addItems(new MediaGalleryItemBuilder().setURL(visuals.image))
      );
    }

    container
      .addActionRowComponents(this.buildPresetMenu(preset))
      .addTextDisplayComponents((text) =>
        text.setContent("-# 2014 kingdom | 2014 kingdom | Başvuru Sistemi")
      );

    return container;
  }

  buildPanelEmbed(visuals) {
    const titleEmoji = emojiMarkup(this.ctx, "ticket_donate");
    const accentColor = this.ctx.store.get("settings.theme.accent", 0x5865f2);
    
    const embed = new EmbedBuilder()
      .setColor(accentColor)
      .setDescription(`${titleEmoji ? `${titleEmoji} ` : ""}**ekip başvuru Sistemi**\nBaşvuru oluşturmak için aşağıdaki menüden size uygun olan kategoriyi seçiniz.\n\n-# 2014 kingdom | 2014 kingdom | Başvuru Sistemi`)
      .setImage(visuals.image);

    return embed;
  }

  async resolvePanelVisuals() {
    const brandingDir = path.join(this.ctx.config.rootDir, "assets", "branding");
    const bannerPath = path.join(brandingDir, TICKET_PANEL_BANNER_FILE);
    const thumbPath = path.join(brandingDir, TICKET_PANEL_THUMB_FILE);
    const thumbnailUrl =
      this.ctx.store.get("settings.theme.ticketPanelThumbnailUrl") || DEFAULT_TICKET_THUMBNAIL;
    const remoteBannerUrl = this.ctx.store.get("settings.theme.ticketPanelBannerUrl");
    const defaultBannerUrl = "https://cdn.discordapp.com/attachments/1517323948012867670/1520500797576843468/image.png?ex=6a416c37&is=6a401ab7&hm=6674548ecb866ccdaacd19348bfe13a0c38b6575e669d62b9c4db21c91f3b707&";
    const files = [];

    try {
      await fs.access(bannerPath);
      files.push(new AttachmentBuilder(bannerPath, { name: TICKET_PANEL_BANNER_FILE }));
      return {
        image: `attachment://${TICKET_PANEL_BANNER_FILE}`,
        thumbnail: thumbnailUrl,
        files
      };
    } catch {
      // Yerel banner yoksa store veya uzak URL kullan
    }

    if (remoteBannerUrl) {
      return {
        image: remoteBannerUrl,
        thumbnail: thumbnailUrl,
        files: []
      };
    }

    try {
      await fs.access(thumbPath);
      files.push(new AttachmentBuilder(thumbPath, { name: TICKET_PANEL_THUMB_FILE }));
      return {
        image: `attachment://${TICKET_PANEL_THUMB_FILE}`,
        thumbnail: thumbnailUrl,
        files
      };
    } catch {
      return {
        image: defaultBannerUrl,
        thumbnail: thumbnailUrl,
        files: []
      };
    }
  }

  async sendPanel(channel, preset = "applications") {
    const visuals = await this.resolvePanelVisuals();
    const menuRow = this.buildPresetMenu(preset);
    
    const embed = new EmbedBuilder()
      .setColor(this.ctx.store.get("settings.theme.accent", 0x5865f2))
      .setAuthor({ name: "Başvuru Paneli" })
      .setDescription(`${emojiMarkup(this.ctx, "ticket_donate") || ""} **ekip başvuru Sistemi**\nBaşvuru oluşturmak için aşağıdaki menüden size uygun olan kategoriyi seçiniz.\n\n-# 2014 kingdom | 2014 kingdom | Başvuru Sistemi`)
      .setImage(visuals.image);

    const sendPayload = {
      embeds: [embed],
      components: [menuRow]
    };
    if (visuals.files && visuals.files.length > 0) {
      sendPayload.files = visuals.files;
    }

    const message = await channel.send(sendPayload);
    
    return message;
  }

  buildReasonModal(type) {
    return new ModalBuilder()
      .setCustomId(`ticket:modal:${type}`)
      .setTitle(`${TICKET_TYPES[type].label} Talebi`)
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId("reason")
            .setLabel("Talep Sebebi")
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true)
            .setMaxLength(800)
        )
      );
  }

  async nextNumber() {
    const current = this.ctx.store.get("ticketCounter", 0) + 1;
    await this.ctx.store.set("ticketCounter", current);
    return current;
  }

  getOpenTicket(memberId) {
    return this.ctx.store
      .get("tickets", [])
      .find((ticket) => ticket.memberId === memberId && ["open", "hidden"].includes(ticket.status));
  }

  getTicket(ticketId) {
    return this.ctx.store.get("tickets", []).find((entry) => entry.id === ticketId) ?? null;
  }

  async setTickets(tickets) {
    await this.ctx.store.set("tickets", tickets);
  }

  async syncControlMessage(ticket) {
    const channel = await this.ctx.client.channels.fetch(ticket.channelId).catch(() => null);
    if (!channel?.isTextBased() || !ticket.controlMessageId) {
      return null;
    }

    const message = await channel.messages.fetch(ticket.controlMessageId).catch(() => null);
    if (!message) {
      return null;
    }

    let statusText = "🔴 - Yetkili Bekliyor";
    if (ticket.status === "hidden") statusText = "⚪ - Gizlendi";
    else if (ticket.claimedBy) statusText = "🟢 - İşlemde";

    const embed = createEmbed(
      this.ctx,
      null,
      `${ticket.memberMention} kişisi **${time(new Date(ticket.createdAt), "R")}** tarihinde destek talebi oluşturdu.\n\nOluşturulan destek talebinin bilgilerini aşağıda belirttim;`,
      {
        color: TICKET_TYPES[ticket.type]?.color ?? this.ctx.store.get("settings.theme.accent"),
        author: {
          name: `${TICKET_TYPES[ticket.type]?.rawEmoji ? TICKET_TYPES[ticket.type].rawEmoji + " " : ""}${TICKET_TYPES[ticket.type]?.label ?? ticket.type} Kategorili Destek!`,
          iconURL: "https://cdn.discordapp.com/attachments/1517323948012867670/1520500797576843468/image.png?ex=6a416c37&is=6a401ab7&hm=6674548ecb866ccdaacd19348bfe13a0c38b6575e669d62b9c4db21c91f3b707&"
        },
        thumbnail: "https://cdn.discordapp.com/attachments/1517323948012867670/1520500797576843468/image.png?ex=6a416c37&is=6a401ab7&hm=6674548ecb866ccdaacd19348bfe13a0c38b6575e669d62b9c4db21c91f3b707&",
        footer: "2014 kingdom  | Ticket Sistemi.",
        fields: [
          { name: "Oluşturan Kullanıcı:", value: `\`\`\`\n${ticket.memberName}\n\`\`\``, inline: false },
          { name: "Kategori:", value: `\`\`\`\n${TICKET_TYPES[ticket.type]?.label ?? ticket.type}\n\`\`\``, inline: false },
          { name: "Durum", value: `\`\`\`\n${statusText}\n\`\`\``, inline: false }
        ]
      }
    );

    await message.edit({
      content: `<@&1520206948270735460> ${ticket.memberMention}`.trim(),
      embeds: [embed],
      components: rows(this.ctx, ticket)
    });

    return message;
  }

  async recordAction(ticketId, type, actorId, payload = {}) {
    const logs = this.ctx.store.get(`ticketLogs.${ticketId}`, []);
    logs.push({
      id: randomId("ticketlog"),
      type,
      actorId,
      payload,
      createdAt: new Date().toISOString()
    });
    await this.ctx.store.set(`ticketLogs.${ticketId}`, logs.slice(-200));
  }

  async createTicket(guild, member, type, reason, creator = null) {
    const meta = TICKET_TYPES[type];
    if (!meta) {
      throw new Error("Gecersiz ticket tipi.");
    }

    let existing = this.getOpenTicket(member.id);
    if (existing) {
      const channelExists = await guild.channels.fetch(existing.channelId).catch(() => null);
      if (!channelExists) {
        existing.status = "closed";
        existing.closedAt = new Date().toISOString();
        existing.closedBy = "system";
        const tickets = this.ctx.store.get("tickets", []);
        const idx = tickets.findIndex((t) => t.id === existing.id);
        if (idx !== -1) {
          tickets[idx] = existing;
          await this.setTickets(tickets);
        }
        existing = null;
      } else {
        return { ticket: existing, channel: channelExists, alreadyOpen: true };
      }
    }

    if ((type === "legal" || type === "illegal") && !this.ctx.store.get(`settings.applications.${type}Open`)) {
      throw new Error(`${meta.label} basvurulari su an kapali.`);
    }

    const number = await this.nextNumber();
    const ticket = {
      id: randomId("ticket"),
      number,
      memberId: member.id,
      memberMention: `${member}`,
      memberName: member.user.username,
      avatarUrl: member.user.displayAvatarURL(),
      type,
      reason,
      createdAt: new Date().toISOString(),
      createdBy: creator?.id ?? member.id,
      status: "open",
      channelId: null,
      controlMessageId: null,
      claimedBy: null,
      claimedAt: null,
      responseMs: null,
      playerClosedAt: null,
      reopenedAt: null
    };

    const supportRoleId = "1520206948270735460";
    const supportRole = guild.roles.cache.get(supportRoleId);
    const finalSupportRoleId = supportRole ? supportRoleId : null;

    let parent = this.ctx.store.get(`settings.categories.${meta.categoryKey}`);
    if (parent) {
      const parentChannel = guild.channels.cache.get(parent) || await guild.channels.fetch(parent).catch(() => null);
      if (!parentChannel || parentChannel.type !== ChannelType.GuildCategory) {
        parent = undefined;
      }
    }

    if (!parent) {
      this.ctx.logger.warn(`Ticket kategorisi bulunamadı: ${meta.categoryKey}`);
    }

    console.log(`[DEBUG] IDs: Everyone=${guild.id}, Member=${member.id}, Support=${finalSupportRoleId}, Parent=${parent}`);

    const permissionOverwrites = [
      {
        id: guild.id,
        deny: [PermissionFlagsBits.ViewChannel]
      },
      {
        id: member.id,
        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory]
      }
    ];

    if (finalSupportRoleId) {
      permissionOverwrites.push({
        id: finalSupportRoleId,
        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory]
      });
    }

    const channel = await guild.channels.create({
      name: safeChannelName(`┆-${number}-┆-${member.user.username}`),
      type: ChannelType.GuildText,
      parent,
      permissionOverwrites
    });

    ticket.channelId = channel.id;
    await this.ctx.store.push("tickets", ticket, 2000);

    const control = await channel.send({
      content: `${supportRoleId ? `<@&${supportRoleId}>` : ""} ${member}`.trim(),
      embeds: [],
      components: []
    });
    ticket.controlMessageId = control.id;
    ticket.channelId = channel.id;

    // Send predefined application message for ekipbasvuru tickets
    if (type === "ekipbasvuru") {
      const applicationMessage = await channel.send({
        content: `Günde Kaç saat aktifsiniz? :\n` +
          `Kaç Yaşındasınız? :\n` +
          `Oynadığınız oluşumlar :\n` +
          `Fivem kaç saatiniz var? :\n` +
          `Gelişmiz Map bilginiz var mı? :\n` +
          `Referansınız Varmı? :\n` +
          `En az 3 adet kill pov :\n` +
          `Farklı Ekiplerde Oynayamazsın Kabul Ediyormusun? :`
      });
      // Pin the message
      await applicationMessage.pin();
    }

    const tickets = this.ctx.store.get("tickets", []);
    const idx = tickets.findIndex((entry) => entry.id === ticket.id);
    if (idx !== -1) {
      tickets[idx] = ticket;
    } else {
      tickets.push(ticket);
    }
    await this.setTickets(tickets);

    await this.syncControlMessage(ticket);
    await this.recordAction(ticket.id, "create", ticket.createdBy, { reason, type, channelId: channel.id });

    await this.ctx.logService.send("ticket", {
      title: "Destek Talebi Basariyla Olusturuldu",
      description: `${member} icin ticket olusturuldu: ${channel}`,
      fields: [
        { name: "Kategori", value: meta.label, inline: true },
        { name: "Sebep", value: reason, inline: false }
      ],
      asset: "ticket_wave"
    });

    return { ticket, channel, alreadyOpen: false };
  }

  async claimTicket(ticketId, member) {
    const tickets = this.ctx.store.get("tickets", []);
    const ticket = tickets.find((entry) => entry.id === ticketId);
    if (!ticket) {
      return null;
    }

    if (!ticket.claimedBy) {
      ticket.claimedBy = member.id;
      ticket.claimedAt = new Date().toISOString();
      ticket.responseMs = new Date(ticket.claimedAt).getTime() - new Date(ticket.createdAt).getTime();
      await this.ctx.moderationService.incrementStat(member.id, "ticketClaim", 1);
      await this.recordAction(ticket.id, "claim", member.id, { responseMs: ticket.responseMs });
      await this.ctx.logService.send("ticketStaff", {
        title: "Destek Talebi Sahiplendi",
        description: `<@${member.id}> yetkilisi ticket talebini sahiplendi.`,
        fields: [{ name: "Ticket", value: `<#${ticket.channelId}>`, inline: true }],
        asset: "ticket_claim"
      });
    }

    await this.setTickets(tickets);
    await this.syncControlMessage(ticket);
    const channel = await this.ctx.client.channels.fetch(ticket.channelId).catch(() => null);
    if (channel?.isTextBased()) {
      await channel.send({
        embeds: [
          createEmbed(
            this.ctx,
            embedTitleWithEmoji(this.ctx, "ticket_claim", "Destek Talebi Sahiplenildi"),
            `${member} tarafindan destek talebi sahiplenildi.`,
            { asset: "ticket_claim" }
          )
        ]
      });
    }

    return ticket;
  }

  async playerClose(ticketId, member) {
    const tickets = this.ctx.store.get("tickets", []);
    const ticket = tickets.find((entry) => entry.id === ticketId);
    if (!ticket) {
      return null;
    }

    ticket.status = "hidden";
    ticket.playerClosedAt = new Date().toISOString();
    await this.setTickets(tickets);
    await this.recordAction(ticket.id, "playerclose", member.id);

    const channel = await this.ctx.client.channels.fetch(ticket.channelId).catch(() => null);
    if (channel?.isTextBased()) {
      await channel.permissionOverwrites.edit(ticket.memberId, {
        ViewChannel: false
      }).catch(() => null);
      await channel.send({
        embeds: [
          createEmbed(
            this.ctx,
            embedTitleWithEmoji(this.ctx, "ticket_close", "Ticket Gizlendi"),
            `${ticket.memberMention} artik bu kanali goremez. Yetkili isterse geri acabilir.`,
            { asset: "ticket_close" }
          )
        ],
        components: rows(this.ctx, ticket)
      });
    }

    await this.syncControlMessage(ticket);
    return ticket;
  }

  async reopenTicket(ticketId, member) {
    const tickets = this.ctx.store.get("tickets", []);
    const ticket = tickets.find((entry) => entry.id === ticketId);
    if (!ticket) {
      return null;
    }

    ticket.status = "open";
    ticket.reopenedAt = new Date().toISOString();
    await this.setTickets(tickets);
    await this.recordAction(ticket.id, "reopen", member.id);

    const channel = await this.ctx.client.channels.fetch(ticket.channelId).catch(() => null);
    if (channel?.isTextBased()) {
      await channel.permissionOverwrites.edit(ticket.memberId, {
        ViewChannel: true,
        SendMessages: true,
        ReadMessageHistory: true
      }).catch(() => null);
      await channel.send({
        embeds: [
          createEmbed(
            this.ctx,
            embedTitleWithEmoji(this.ctx, "ticket_reopen", "Destek Talebi Geri Acildi"),
            `${member} adli yetkili destek talebini geri acti.`,
            { asset: "ticket_reopen" }
          )
        ]
      });
    }

    await this.syncControlMessage(ticket);
    return ticket;
  }

  async fetchTranscriptMessages(channel) {
    const limit = this.ctx.store.get("settings.ticketSystem.transcriptLimit", 200);
    let lastId = null;
    const messages = [];

    while (messages.length < limit) {
      const batch = await channel.messages.fetch({ limit: Math.min(100, limit - messages.length), before: lastId }).catch(() => null);
      if (!batch?.size) {
        break;
      }
      const sorted = [...batch.values()].sort((left, right) => left.createdTimestamp - right.createdTimestamp);
      messages.push(...sorted);
      lastId = sorted[0].id;
      if (batch.size < 100) {
        break;
      }
    }

    return messages.slice(0, limit);
  }

  async buildTranscriptFile(ticket, channel) {
    const messages = await this.fetchTranscriptMessages(channel);
    const transcriptFolder = transcriptDir(this.ctx.config.rootDir);
    await ensureDir(transcriptFolder);
    const targetPath = path.join(transcriptFolder, `${ticket.number}-${ticket.memberId}.html`);

    const html = `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <title>Ticket Transcript</title>
  <style>
    body { background:#14131b; color:#eee; font-family:Segoe UI,Arial,sans-serif; padding:24px; }
    .meta { background:#1e1d28; padding:16px; border-radius:12px; margin-bottom:18px; }
    .msg { padding:14px 16px; background:#1a1823; border-left:4px solid #74b9ff; border-radius:10px; margin:12px 0; }
    .head { color:#9bd1ff; font-weight:700; margin-bottom:8px; }
    .time { color:#8a89a4; font-size:12px; }
    .content { white-space:pre-wrap; color:#f4effb; }
    .attachments { margin-top:8px; color:#55efc4; }
  </style>
</head>
<body>
  <div class="meta">
    <h1>Ticket #${ticket.number}</h1>
    <div>Acan: ${escapeHtml(ticket.memberName)} (${ticket.memberId})</div>
    <div>Kategori: ${escapeHtml(TICKET_TYPES[ticket.type]?.label ?? ticket.type)}</div>
    <div>Acilis: ${escapeHtml(toDisplayDate(ticket.createdAt))}</div>
  </div>
  ${messages
        .map((message) => {
          const attachments = [...message.attachments.values()].map((file) => file.url).join("<br>");
          return `<div class="msg">
        <div class="head">${escapeHtml(message.author?.tag ?? "Bilinmeyen")} <span class="time">${escapeHtml(
            toDisplayDate(message.createdAt)
          )}</span></div>
        <div class="content">${escapeHtml(message.content || "[bos mesaj]")}</div>
        ${attachments ? `<div class="attachments">${attachments}</div>` : ""}
      </div>`;
        })
        .join("\n")}
</body>
</html>`;

    await fs.writeFile(targetPath, html, "utf8");
    return targetPath;
  }

  async closeTicket(ticketId, member) {
    const tickets = this.ctx.store.get("tickets", []);
    const ticket = tickets.find((entry) => entry.id === ticketId);
    if (!ticket) {
      return null;
    }

    ticket.status = "closed";
    ticket.closedAt = new Date().toISOString();
    ticket.closedBy = member.id;
    await this.setTickets(tickets);
    await this.recordAction(ticket.id, "close", member.id);

    const channel = await this.ctx.client.channels.fetch(ticket.channelId).catch(() => null);
    let transcriptPath = null;
    if (channel?.isTextBased()) {
      transcriptPath = await this.buildTranscriptFile(ticket, channel);
    }

    await this.ctx.logService.send("ticketTranscript", {
      title: "Ticket Kapatildi",
      description: `Ticket #${ticket.number} kapatildi.`,
      fields: [
        { name: "Ticket Sahibi", value: ticket.memberMention, inline: true },
        { name: "Kapatan", value: `${member}`, inline: true },
        { name: "Sebep", value: TICKET_TYPES[ticket.type]?.label ?? ticket.type, inline: false },
        { name: "Acilma Tarihi", value: toDisplayDate(ticket.createdAt), inline: true }
      ],
      asset: "ticket_close"
    });

    const transcriptChannelId = this.ctx.store.get("settings.transcriptChannelId") ?? this.ctx.store.get("settings.logChannels.ticketTranscript");
    const transcriptChannel = transcriptChannelId
      ? await this.ctx.client.channels.fetch(transcriptChannelId).catch(() => null)
      : null;
    if (transcriptChannel?.isTextBased() && transcriptPath) {
      const attachment = new AttachmentBuilder(transcriptPath);
      await transcriptChannel.send({
        files: [attachment],
        embeds: [
          createEmbed(
            this.ctx,
            embedTitleWithEmoji(this.ctx, "ticket_close", `Ticket Adi: | ${ticket.number} | ${ticket.memberName}`),
            "Ticket bilgileri asagida belirtilmistir.",
            {
              asset: "ticket_close",
              fields: [
                { name: "Ticketi kapatan yetkili", value: `${member.user.username} - ${member.id}`, inline: false },
                { name: "Ticket sahibi", value: `${ticket.memberName} - ${ticket.memberId}`, inline: false },
                { name: "Ticket acilma sebebi", value: TICKET_TYPES[ticket.type]?.label ?? ticket.type, inline: false },
                { name: "Ticket acilma tarihi", value: `${toDisplayDate(ticket.createdAt)} - ${time(new Date(ticket.createdAt), "R")}`, inline: false }
              ]
            }
          )
        ]
      }).catch(() => null);
    }

    if (channel) {
      setTimeout(() => {
        channel.delete("Ticket kapatildi").catch(() => null);
      }, 2000);
    }

    return { ticket, transcriptPath };
  }

  async addMember(ticketId, member) {
    const ticket = this.getTicket(ticketId);
    if (!ticket) {
      return null;
    }
    const channel = await this.ctx.client.channels.fetch(ticket.channelId).catch(() => null);
    if (!channel?.isTextBased()) {
      return null;
    }
    await channel.permissionOverwrites.edit(member.id, {
      ViewChannel: true,
      SendMessages: true,
      ReadMessageHistory: true
    });
    await this.recordAction(ticketId, "add-member", member.id);
    await this.ctx.logService.send("ticketStaff", {
      title: "Ticket Uyesi Eklendi",
      description: `${member} ticket kanalina eklendi.`,
      fields: [{ name: "Ticket", value: `${channel}`, inline: true }],
      asset: "ticket_claim"
    });
    return ticket;
  }

  async removeMember(ticketId, member) {
    const ticket = this.getTicket(ticketId);
    if (!ticket) {
      return null;
    }
    const channel = await this.ctx.client.channels.fetch(ticket.channelId).catch(() => null);
    if (!channel?.isTextBased()) {
      return null;
    }
    await channel.permissionOverwrites.delete(member.id).catch(() => null);
    await this.recordAction(ticketId, "remove-member", member.id);
    await this.ctx.logService.send("ticketStaff", {
      title: "Ticket Uyesi Cikarildi",
      description: `${member} ticket kanalindan cikartildi.`,
      fields: [{ name: "Ticket", value: `${channel}`, inline: true }],
      asset: "ticket_close"
    });
    return ticket;
  }

  async renameTicket(ticketId, name) {
    const ticket = this.getTicket(ticketId);
    if (!ticket) {
      return null;
    }
    const channel = await this.ctx.client.channels.fetch(ticket.channelId).catch(() => null);
    if (!channel?.isTextBased()) {
      return null;
    }
    await channel.setName(safeChannelName(name)).catch(() => null);
    await this.recordAction(ticketId, "rename", null, { name });
    return ticket;
  }

  statsForUser(userId) {
    const tickets = this.ctx.store.get("tickets", []);
    const filtered = tickets.filter((entry) => entry.claimedBy === userId);
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const week = 7 * day;
    return {
      total: filtered.length,
      daily: filtered.filter((entry) => now - new Date(entry.createdAt).getTime() < day).length,
      weekly: filtered.filter((entry) => now - new Date(entry.createdAt).getTime() < week).length
    };
  }

  topStaff() {
    const tickets = this.ctx.store.get("tickets", []).filter((entry) => entry.claimedBy);
    const map = new Map();
    for (const ticket of tickets) {
      map.set(ticket.claimedBy, (map.get(ticket.claimedBy) ?? 0) + 1);
    }
    return [...map.entries()].sort((left, right) => right[1] - left[1]);
  }
}