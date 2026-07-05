import { LOG_TYPES } from "../constants.js";
import { createEmbed, embedTitleWithEmoji } from "../embeds.js";
import { truncate } from "../utils.js";

export class LogService {
  constructor(ctx) {
    this.ctx = ctx;
  }

  getTypeMeta(type) {
    return LOG_TYPES.find((entry) => entry.key === type) ?? {
      key: type,
      label: type,
      color: this.ctx.store.get("settings.theme.accent", 0x1f6feb)
    };
  }

  getChannelId(type) {
    const forcedChannels = {
      ticket: "1521388009973616727"
    };
    if (forcedChannels[type]) return forcedChannels[type];
    return this.ctx.store.get(`settings.logChannels.${type}`) ?? this.ctx.store.get("settings.statusChannelId");
  }

  async send(type, payload = {}) {
    const meta = this.getTypeMeta(type);
    const channelId = payload.channelId ?? this.getChannelId(type);
    if (!channelId) {
      this.ctx.logger.warn(`Log kanalı bulunamadı: ${type}`);
      return null;
    }

    const channel = await this.ctx.client.channels.fetch(channelId).catch((error) => {
      this.ctx.logger.error(`Log kanalı fetch hatası (${type}): ${error.message}`);
      return null;
    });
    if (!channel?.isTextBased()) {
      this.ctx.logger.warn(`Log kanalı metin kanalı değil: ${type}, channelId: ${channelId}`);
      return null;
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const dateFormatted = new Intl.DateTimeFormat("tr-TR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    }).format(new Date());
    const todayFormatted = new Intl.DateTimeFormat("tr-TR", {
      hour: "2-digit",
      minute: "2-digit"
    }).format(new Date());

    // Veri Çıkarımı
    let executorMention = payload.executor ?? "Bilinmeyen Yetkili";
    if (!payload.executor) {
      const mentionMatch = payload.description?.match(/<@!?(\d+)>/);
      if (mentionMatch) executorMention = mentionMatch[0];
    }

    const actionName = payload.title ?? meta.label;
    const isGuard = type === "guard" || type === "security";
    const resultHeader = payload.resultHeader ?? (isGuard ? "İşlem Uygulandı (Kısıtlama)" : "İşlem Uygulanmadı (Güvenli Liste)");
    const diffSign = payload.diffSign ?? (isGuard ? "-" : "+");
    const resultText = payload.resultText ?? (isGuard ? "gerekli işlemi yaptım" : "işlem yapmadım");

    // ANSI Blok Hazırlığı
    let ansiFields = `\u001b[36mİşlem\u001b[0m: \u001b[37m${actionName}\u001b[0m\n`;
    
    // Eğer description varsa ve executor mention değilse ekleyelim
    if (payload.description && !payload.description.includes(executorMention)) {
      ansiFields += `\u001b[36mDetay\u001b[0m: \u001b[37m${payload.description.replace(/<@!?\d+>/g, "").trim()}\u001b[0m\n`;
    }

    for (const field of payload.fields ?? []) {
      ansiFields += `\u001b[36m${field.name}\u001b[0m: \u001b[37m${field.value}\u001b[0m\n`;
    }
    ansiFields += `\u001b[36mTarih\u001b[0m: \u001b[37m${dateFormatted}\u001b[0m`;

    const finalContent = `${executorMention} isimli üye <t:${timestamp}:R> **${actionName}** yaptı. Bu yüzden kişiye **${resultText}**.

Aşağıda işlem yapan kişi hakkındaki bilgileri verdim.
\`\`\`diff
${diffSign} ${resultHeader}
\`\`\`
\`\`\`ansi
${ansiFields}
\`\`\`
     -# 2014 • bugün saat ${todayFormatted}`;

    return channel.send({
      content: finalContent,
      components: payload.components
    }).catch((error) => {
      this.ctx.logger.error(`Log mesajı gönderilemedi (${type}): ${error.message}`);
      return null;
    });
  }

  async recordAccess(user, logKey, summary) {
    await this.ctx.store.push(
      "logAccess",
      {
        userId: user.id,
        logKey,
        summary,
        createdAt: new Date().toISOString()
      },
      100
    );

    return this.send("audit", {
      title: "Log Goruntulendi",
      description: `${user} kullanicisi \`${logKey}\` logunu acti.`,
      fields: [{ name: "Ozet", value: summary || "-" }],
      asset: "log_pulse"
    });
  }

  async resetHistory() {
    await this.ctx.store.set("logAccess", []);
  }
}
