import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import { SERVER_STATUS_LABELS, REGISTRATION_STATUS_LABELS } from "../constants.js";
import { createEmbed, embedTitleWithEmoji } from "../embeds.js";

function normalizeEndpoint(endpoint) {
  if (!endpoint) {
    return null;
  }

  const normalized = endpoint.replace(/\/+$/, "");

  try {
    const url = new URL(normalized);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString().replace(/\/+$/, "") : null;
  } catch {
    return null;
  }
}

async function fetchJson(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

export class FiveMService {
  constructor(ctx) {
    this.ctx = ctx;
  }

  get endpoint() {
    return normalizeEndpoint(
      this.ctx.store.get("settings.serverStatus.endpoint") ?? this.ctx.config.fivemEndpoint
    );
  }

  async refreshServerMeta() {
    if (!this.endpoint) {
      return null;
    }

    try {
      const [dynamic, info, players] = await Promise.all([
        fetchJson(`${this.endpoint}/dynamic.json`),
        fetchJson(`${this.endpoint}/info.json`).catch(() => ({})),
        fetchJson(`${this.endpoint}/players.json`).catch(() => [])
      ]);

      const meta = {
        fetchedAt: new Date().toISOString(),
        hostname: dynamic.hostname ?? info.vars?.sv_projectName ?? "Bilinmiyor",
        clients: dynamic.clients ?? players.length ?? 0,
        svMaxclients: dynamic.sv_maxclients ?? info.vars?.sv_maxclients ?? 0,
        players,
        gametype: info.vars?.gametype ?? "-",
        mapname: info.vars?.mapname ?? "-"
      };

      await this.ctx.store.set("serverMeta", meta);
      return meta;
    } catch (error) {
      this.ctx.logger.warn(`FiveM verisi alinamadi: ${error.message}`);
      return this.ctx.store.get("serverMeta", null);
    }
  }

  async setServerStatus(mode, message, options = {}) {
    const state = {
      ...this.ctx.store.get("settings.serverStatus"),
      mode,
      message,
      updatedAt: new Date().toISOString(),
      ip: options.ip ?? this.ctx.store.get("settings.serverStatus.ip"),
      endpoint: options.endpoint ?? this.ctx.store.get("settings.serverStatus.endpoint") ?? this.ctx.config.fivemEndpoint,
      maintenanceStart: options.maintenanceStart ?? this.ctx.store.get("settings.serverStatus.maintenanceStart"),
      maintenanceEnd: options.maintenanceEnd ?? this.ctx.store.get("settings.serverStatus.maintenanceEnd"),
      restartTime: options.restartTime ?? this.ctx.store.get("settings.serverStatus.restartTime"),
      connectButtonUrl: options.connectButtonUrl ?? this.ctx.store.get("settings.serverStatus.connectButtonUrl") ?? this.ctx.store.get("settings.links.connectUrl"),
      teamspeak: options.teamspeak ?? this.ctx.store.get("settings.serverStatus.teamspeak") ?? "Voice Chat"
    };

    await this.ctx.store.set("settings.serverStatus", state);
    return state;
  }

  async setRegistrationStatus(mode, message) {
    const state = {
      mode,
      message,
      updatedAt: new Date().toISOString()
    };
    await this.ctx.store.set("settings.registrationStatus", state);
    return state;
  }

  async broadcastServerStatus(channel = null) {
    const state = this.ctx.store.get("settings.serverStatus");
    const meta = SERVER_STATUS_LABELS[state.mode] ?? SERVER_STATUS_LABELS.kapali;
    const live = await this.refreshServerMeta();
    const targetChannelId = channel?.id ?? this.ctx.store.get("settings.statusChannelId");
    if (!targetChannelId) {
      return null;
    }

    const targetChannel = channel ?? (await this.ctx.client.channels.fetch(targetChannelId).catch(() => null));
    if (!targetChannel?.isTextBased()) {
      return null;
    }

    const description =
      state.mode === "bakim" && state.maintenanceStart && state.maintenanceEnd
        ? `${state.message}\nBakim baslangic saati: ${state.maintenanceStart}\nBakim bitis saati: ${state.maintenanceEnd}`
        : state.mode === "restart" && state.restartTime
          ? `${state.message}\nRestart saati: ${state.restartTime}`
          : state.message;

    const embed = createEmbed(
      this.ctx,
      embedTitleWithEmoji(this.ctx, meta.asset, `${this.ctx.store.get("settings.theme.brandName")} | ${meta.title}`),
      description,
      {
        color: meta.color,
        asset: meta.asset,
        fields: [
          { name: "Sunucu Durumu", value: meta.title.replace("Sunucu ", ""), inline: false },
          { name: "Sunucu IP Adresi", value: state.ip || "Yok", inline: false },
          { name: "Sunucu TS Adresi", value: state.teamspeak || "Voice Chat", inline: false },
          { name: "Oyuncu", value: live ? `${live.clients}/${live.svMaxclients}` : "-", inline: false }
        ],
        image:
          state.mode === "aktif"
            ? this.ctx.store.get("settings.theme.activeGifUrl")
            : state.mode === "bakim"
              ? this.ctx.store.get("settings.theme.maintenanceGifUrl")
              : state.mode === "restart"
                ? this.ctx.store.get("settings.theme.restartGifUrl")
                : this.ctx.store.get("settings.theme.panelImageUrl"),
        thumbnail: this.ctx.store.get("settings.theme.panelThumbnailUrl") ?? undefined
      }
    );

    const components = [];
    if (state.connectButtonUrl && state.connectButtonUrl.trim() !== "") {
      try {
        new URL(state.connectButtonUrl);
        components.push(
          new ActionRowBuilder().addComponents(
            new ButtonBuilder().setLabel("Sunucuya Baglan").setStyle(ButtonStyle.Link).setURL(state.connectButtonUrl)
          )
        );
      } catch (e) {
        // invalid URL: skip adding the button
      }
    }

    const safeComponents = components.map((row) => (row && typeof row.toJSON === "function") ? row.toJSON() : row);

    await targetChannel.send({ embeds: [embed], components: safeComponents });

    await this.ctx.logService.send("serverStatus", {
      title: meta.title,
      description,
      fields: [
        { name: "IP", value: state.ip || "-", inline: true },
        { name: "Endpoint", value: state.endpoint || "-", inline: true }
      ],
      color: meta.color,
      asset: meta.asset
    });
  }

  async broadcastRegistrationStatus(channel = null) {
    const state = this.ctx.store.get("settings.registrationStatus");
    const meta = REGISTRATION_STATUS_LABELS[state.mode] ?? REGISTRATION_STATUS_LABELS.kapali;
    const targetChannelId = channel?.id ?? this.ctx.store.get("settings.statusChannelId");
    if (!targetChannelId) {
      return null;
    }

    const targetChannel = channel ?? (await this.ctx.client.channels.fetch(targetChannelId).catch(() => null));
    if (!targetChannel?.isTextBased()) {
      return null;
    }

    const embed = createEmbed(this.ctx, meta.title, state.message, {
      color: meta.color,
      asset: state.mode === "aktif" ? "status_live" : "status_offline",
      thumbnail: this.ctx.store.get("settings.theme.panelThumbnailUrl") ?? undefined
    });

    await targetChannel.send({ embeds: [embed] });

    await this.ctx.logService.send("serverStatus", {
      title: meta.title,
      description: state.message,
      color: meta.color,
      asset: state.mode === "aktif" ? "status_live" : "status_offline"
    });
  }

  async addBan(userId, reason, staffId, acReason = null) {
    const existing = this.ctx.store.get("bans", []).find((entry) => entry.userId === userId && entry.active);
    if (existing) {
      return existing;
    }

    const record = {
      id: `ban_${Date.now()}`,
      userId,
      reason,
      staffId,
      acReason,
      active: true,
      createdAt: new Date().toISOString()
    };

    await this.ctx.store.push("bans", record, 1000);
    return record;
  }

  async removeBan(userId, staffId, note = "Ban affi") {
    const bans = this.ctx.store.get("bans", []);
    const next = bans.map((entry) =>
      entry.userId === userId && entry.active
        ? { ...entry, active: false, removedBy: staffId, removedAt: new Date().toISOString(), note }
        : entry
    );
    await this.ctx.store.set("bans", next);
    return next.find((entry) => entry.userId === userId);
  }

  getBan(userId) {
    return this.ctx.store.get("bans", []).find((entry) => entry.userId === userId && entry.active) ?? null;
  }

  async addWhitelist(userId, staffId, mode = "detayli", note = "") {
    const existing = this.ctx.store.get("whitelist", []).find((entry) => entry.userId === userId && entry.active);
    if (existing) {
      return existing;
    }

    const record = {
      id: `wh_${Date.now()}`,
      userId,
      staffId,
      mode,
      note,
      active: true,
      createdAt: new Date().toISOString()
    };
    await this.ctx.store.push("whitelist", record, 1000);
    return record;
  }

  async removeWhitelist(userId, staffId, note = "") {
    const whitelist = this.ctx.store.get("whitelist", []);
    const next = whitelist.map((entry) =>
      entry.userId === userId && entry.active
        ? { ...entry, active: false, removedBy: staffId, removedAt: new Date().toISOString(), note }
        : entry
    );
    await this.ctx.store.set("whitelist", next);
    return next.find((entry) => entry.userId === userId);
  }

  async addBlacklist(userId, staffId, reason) {
    const existing = this.ctx.store.get("blacklists", []).find((entry) => entry.userId === userId && entry.active);
    if (existing) {
      return existing;
    }

    const record = {
      id: `bl_${Date.now()}`,
      userId,
      staffId,
      reason,
      active: true,
      createdAt: new Date().toISOString()
    };
    await this.ctx.store.push("blacklists", record, 500);
    return record;
  }

  async removeBlacklist(userId, staffId, reason = "") {
    const records = this.ctx.store.get("blacklists", []);
    const next = records.map((entry) =>
      entry.userId === userId && entry.active
        ? { ...entry, active: false, removedBy: staffId, removedAt: new Date().toISOString(), reason }
        : entry
    );
    await this.ctx.store.set("blacklists", next);
    return next.find((entry) => entry.userId === userId);
  }

  async setTeamState(teamName, isOpen, meta = {}) {
    const teams = this.ctx.store.get("teams", {});
    teams[teamName] = {
      ...(teams[teamName] ?? {}),
      name: teamName,
      open: isOpen,
      updatedAt: new Date().toISOString(),
      ...meta
    };
    await this.ctx.store.set("teams", teams);
    return teams[teamName];
  }

  getTeamState(teamName) {
    return this.ctx.store.get(`teams.${teamName}`) ?? null;
  }

  async addRecord(staffId, amount = 1) {
    const current = this.ctx.store.get(`records.${staffId}`, 0);
    await this.ctx.store.set(`records.${staffId}`, current + amount);
    return current + amount;
  }

  async resetRecords(staffId = null) {
    if (staffId) {
      await this.ctx.store.set(`records.${staffId}`, 0);
      return;
    }

    await this.ctx.store.set("records", {});
  }

  getRecordBoard(guild) {
    const records = this.ctx.store.get("records", {});
    return Object.entries(records)
      .map(([userId, total]) => ({
        userId,
        total,
        member: guild.members.cache.get(userId) ?? null
      }))
      .sort((left, right) => right.total - left.total);
  }

  async submitForm(key, payload) {
    await this.ctx.store.push(`forms.${key}`, payload, 500);
    return payload;
  }

  async toggleApplications(kind, open) {
    const path = kind === "legal" ? "settings.applications.legalOpen" : "settings.applications.illegalOpen";
    await this.ctx.store.set(path, open);
  }

  async changeServerIp(ip) {
    const current = this.ctx.store.get("settings.serverStatus");
    await this.ctx.store.set("settings.serverStatus", {
      ...current,
      ip,
      endpoint: current.endpoint ?? this.ctx.config.fivemEndpoint
    });
  }

  getUserSummary(member) {
    const ban = this.getBan(member.id);
    const whitelist = this.ctx.store.get("whitelist", []).find((entry) => entry.userId === member.id && entry.active);
    const blacklist = this.ctx.store.get("blacklists", []).find((entry) => entry.userId === member.id && entry.active);

    return {
      id: member.id,
      tag: member.user.tag,
      joinedAt: member.joinedAt?.toISOString() ?? null,
      roles: member.roles.cache
        .filter((role) => role.id !== member.guild.id)
        .map((role) => role.toString()),
      voice: member.voice.channel ? member.voice.channel.toString() : "Seste degil",
      ban,
      whitelist,
      blacklist
    };
  }

  async addEvent(payload) {
    await this.ctx.store.push(
      "events",
      {
        id: `event_${Date.now()}`,
        createdAt: new Date().toISOString(),
        ...payload
      },
      100
    );
  }
}
