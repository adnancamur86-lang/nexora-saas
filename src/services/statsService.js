import { AttachmentBuilder } from "discord.js";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { createEmbed, embedTitleWithEmoji } from "../embeds.js";
import { nowIso, toDisplayDate } from "../utils.js";

function supportId() {
  return `${Date.now()}${Math.floor(Math.random() * 1000)}`;
}

export class StatsService {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async recordCommand(userId, commandName) {
    const current = this.ctx.store.get(`stats.commands.${commandName}.${userId}`, 0);
    await this.ctx.store.set(`stats.commands.${commandName}.${userId}`, current + 1);
  }

  async recordSupport(payload) {
    const record = {
      id: supportId(),
      createdAt: nowIso(),
      ...payload
    };
    await this.ctx.store.push("supportRecords", record, 1000);
    await this.ctx.store.set(
      `stats.support.${payload.staffId}`,
      {
        total: this.ctx.store.get(`stats.support.${payload.staffId}.total`, 0) + 1,
        updatedAt: nowIso()
      }
    );
    await this.ctx.moderationService.incrementStat(payload.staffId, "supportGiven", 1);
    await this.ctx.logService.send("supportStats", {
      title: "Destek Kaydi",
      description: `<@${payload.staffId}> yeni destek kaydi girdi.`,
      fields: [
        { name: "Sikayet Eden", value: payload.reporterIds.map((id) => `<@${id}>`).join(", ") || "-", inline: false },
        { name: "Sikayet Edilen", value: payload.targetIds.map((id) => `<@${id}>`).join(", ") || "-", inline: false },
        { name: "Sebep", value: payload.reason, inline: false },
        { name: "Sonuc", value: payload.result, inline: false }
      ],
      asset: "support_ping"
    });
    return record;
  }

  listSupportRecords(staffId = null) {
    const records = this.ctx.store.get("supportRecords", []);
    return staffId ? records.filter((entry) => entry.staffId === staffId) : records;
  }

  supportSummary(staffId) {
    const records = this.listSupportRecords(staffId);
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const week = 7 * day;
    const month = 30 * day;

    return {
      total: records.length,
      today: records.filter((entry) => now - new Date(entry.createdAt).getTime() < day).length,
      week: records.filter((entry) => now - new Date(entry.createdAt).getTime() < week).length,
      month: records.filter((entry) => now - new Date(entry.createdAt).getTime() < month).length,
      recent: records.slice(-5).reverse()
    };
  }

  async buildSupportCanvas(member) {
    const summary = this.supportSummary(member.id);
    const canvas = createCanvas(920, 420);
    const context = canvas.getContext("2d");

    context.fillStyle = "#2b1632";
    context.fillRect(0, 0, 920, 420);
    context.fillStyle = "#3a2243";
    context.fillRect(28, 28, 864, 364);
    context.fillStyle = "#7a3cff";
    context.fillRect(28, 28, 10, 364);

    const avatar = await loadImage(member.displayAvatarURL({ extension: "png", size: 256 }));
    context.save();
    context.beginPath();
    context.arc(110, 100, 46, 0, Math.PI * 2);
    context.clip();
    context.drawImage(avatar, 64, 54, 92, 92);
    context.restore();

    context.fillStyle = "#ffffff";
    context.font = "700 32px Sans";
    context.fillText(`${member.displayName} - Destek Istatistikleri`, 180, 92);
    context.font = "600 24px Sans";
    context.fillStyle = "#dcc8f2";
    context.fillText(`Toplam: ${summary.total}`, 72, 190);
    context.fillText(`Bugun: ${summary.today}`, 72, 230);
    context.fillText(`Bu Hafta: ${summary.week}`, 72, 270);
    context.fillText(`Bu Ay: ${summary.month}`, 72, 310);

    context.fillStyle = "#ffffff";
    context.font = "700 26px Sans";
    context.fillText("Son Destekler", 450, 160);
    context.font = "500 18px Sans";
    let y = 200;
    for (const entry of summary.recent) {
      context.fillStyle = "#e9dcff";
      context.fillText(`${toDisplayDate(entry.createdAt)} - ${entry.reason}`, 450, y);
      y += 34;
    }

    return canvas.encode("png");
  }

  async sendSupportStats(interaction, member) {
    const buffer = await this.buildSupportCanvas(member);
    const attachment = new AttachmentBuilder(buffer, { name: "support-stats.png" });
    await interaction.reply({
      files: [attachment],
      embeds: [
        createEmbed(
          this.ctx,
          embedTitleWithEmoji(this.ctx, "stats_chart", `${member.displayName} - Destek`),
          "Destek istatistik karti hazirlandi.",
          {
            asset: "stats_chart",
            image: "attachment://support-stats.png"
          }
        )
      ],
      flags: 64
    });
  }
}
