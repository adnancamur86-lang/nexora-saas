import fs from "node:fs/promises";
import { AttachmentBuilder } from "discord.js";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { createEmbed, embedTitleWithEmoji } from "../embeds.js";

export class AnnouncementService {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async buildWelcomeCard(member) {
    const canvas = createCanvas(1024, 360);
    const context = canvas.getContext("2d");

    const gradient = context.createLinearGradient(0, 0, 1024, 360);
    gradient.addColorStop(0, "#071b2c");
    gradient.addColorStop(1, "#123e63");
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);

    if (this.ctx.config.welcomeBackground) {
      try {
        const background = await loadImage(this.ctx.config.welcomeBackground);
        context.drawImage(background, 0, 0, canvas.width, canvas.height);
        context.fillStyle = "rgba(0, 0, 0, 0.45)";
        context.fillRect(0, 0, canvas.width, canvas.height);
      } catch {
        // Arka plan gorseli opsiyonel.
      }
    }

    context.fillStyle = "rgba(255, 255, 255, 0.08)";
    context.beginPath();
    context.roundRect(42, 42, 940, 276, 32);
    context.fill();

    const avatar = await loadImage(member.displayAvatarURL({ extension: "png", size: 256 }));
    context.save();
    context.beginPath();
    context.arc(180, 180, 88, 0, Math.PI * 2);
    context.closePath();
    context.clip();
    context.drawImage(avatar, 92, 92, 176, 176);
    context.restore();

    context.strokeStyle = "#37d67a";
    context.lineWidth = 6;
    context.beginPath();
    context.arc(180, 180, 94, 0, Math.PI * 2);
    context.stroke();

    context.fillStyle = "#ffffff";
    context.font = "700 42px Sans";
    context.fillText("Sunucuya hos geldin", 320, 126);

    context.fillStyle = "#d7ecff";
    context.font = "700 58px Sans";
    context.fillText(member.displayName.slice(0, 18), 320, 190);

    context.fillStyle = "#8bd1ff";
    context.font = "500 28px Sans";
    context.fillText(member.guild.name.slice(0, 30), 320, 238);

    context.fillStyle = "#9ee6b8";
    context.font = "500 24px Sans";
    context.fillText("DM sistemi aktif", 320, 286);

    return canvas.encode("png");
  }

  async sendWelcomeDm(member) {
    if (!this.ctx.store.get("settings.featureToggles.welcomeDm")) {
      return;
    }

    const buffer = await this.buildWelcomeCard(member);
    const attachment = new AttachmentBuilder(buffer, { name: "welcome-card.png" });
    const embed = createEmbed(
      this.ctx,
      embedTitleWithEmoji(this.ctx, "support_ping", "Hos Geldin"),
      "Sunucuya giris yaptigin icin bu kart otomatik gonderildi.",
      {
        color: 0x37d67a,
        asset: "support_ping",
        image: "attachment://welcome-card.png"
      }
    );

    await member.send({ embeds: [embed], files: [attachment] }).catch(() => null);
  }

  async announceToMember(member, title, content, asset = "support_ping") {
    const embed = createEmbed(this.ctx, embedTitleWithEmoji(this.ctx, asset, title), content, {
      asset
    });
    await member.send({ embeds: [embed] }).catch(() => null);
    await this.ctx.logService.send("announcement", {
      title: "Kisiye DM Duyuru Gonderildi",
      description: `${member} kullanicisina DM gonderildi.`,
      fields: [{ name: "Baslik", value: title, inline: true }],
      asset
    });
  }

  async announceToRole(role, title, content, asset = "support_ping", options = {}) {
    const cachedBefore = role.guild.members.cache.size;
    let fetchedMembers = null;
    let fetchError = null;

    if (options.fetchMembers !== false) {
      try {
        fetchedMembers = await role.guild.members.fetch({ time: options.fetchTimeout ?? 120000 });
      } catch (error) {
        fetchError = error;
        this.ctx.logger?.warn(`Role DM member fetch failed for ${role.id}: ${error?.message ?? error}`);
      }
    }

    const members = role.guild.members.cache.filter((member) => member.roles.cache.has(role.id) && !member.user.bot);
    if (fetchError && options.requireFullFetch) {
      return {
        total: 0,
        success: 0,
        failed: 0,
        aborted: true,
        cachedRoleMembers: members.size,
        cachedGuildMembers: cachedBefore,
        fetchedGuildMembers: fetchedMembers?.size ?? null,
        fetchError: fetchError.message ?? String(fetchError)
      };
    }

    let success = 0;
    let failed = 0;
    let processed = 0;
    const failureReasons = {};
    const embed = createEmbed(this.ctx, embedTitleWithEmoji(this.ctx, asset, title), content, {
      asset,
      color: options.color,
      footer: options.footer ?? "DM Sistemi",
      author: options.author
    });

    for (const [, member] of members) {
      try {
        await member.send({ embeds: [embed] });
        success += 1;
      } catch (error) {
        failed += 1;
        const code = error?.code ? String(error.code) : "unknown";
        failureReasons[code] = (failureReasons[code] ?? 0) + 1;
      }

      processed += 1;
      if (typeof options.onProgress === "function" && (processed % 25 === 0 || processed === members.size)) {
        await options.onProgress({ processed, total: members.size, success, failed }).catch(() => null);
      }
    }

    await this.ctx.logService.send("announcement", {
      title: "Role DM Duyuru Gonderildi",
      description: `${role} rolune toplu DM duyuru gitti.`,
      fields: [
        { name: "Rol", value: `${role.name} (${role.id})`, inline: false },
        { name: "Baslik", value: title, inline: false },
        { name: "Toplam Uye", value: String(members.size), inline: true },
        { name: "Basarili", value: String(success), inline: true },
        { name: "Basarisiz", value: String(failed), inline: true },
        ...(Object.keys(failureReasons).length
          ? [{ name: "Basarisiz Kodlari", value: Object.entries(failureReasons).map(([code, count]) => `${code}: ${count}`).join(", "), inline: false }]
          : [])
      ],
      asset
    });

    return {
      total: members.size,
      success,
      failed,
      failureReasons,
      cachedGuildMembers: cachedBefore,
      fetchedGuildMembers: fetchedMembers?.size ?? null
    };
  }

  async announceToStaff(guild, title, content) {
    const roleId = this.ctx.store.get("settings.staffRoleId");
    const role = roleId ? guild.roles.cache.get(roleId) : null;
    if (!role) {
      return 0;
    }

    await this.announceToRole(role, title, content, "support_ping");
    return role.members.size;
  }

  async sendImage(channel, imageUrl, description = "Gorsel paylasildi.") {
    const embed = createEmbed(this.ctx, embedTitleWithEmoji(this.ctx, "ticket_wave", "Resim Gonderimi"), description, {
      asset: "ticket_wave",
      image: imageUrl
    });

    await channel.send({ embeds: [embed] });
  }
}
