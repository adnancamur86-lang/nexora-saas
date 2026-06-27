export class SecurityService {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async handleMemberJoin(member) {
    const now = Date.now();
    const accountAge = now - member.user.createdTimestamp;
    const isSafe = accountAge > 7 * 24 * 60 * 60 * 1000; // 7 days

    const presence = member.presence;
    const clientStatus = presence?.clientStatus;
    const devices = [];
    
    if (clientStatus) {
      if (clientStatus.desktop) devices.push("Desktop");
      if (clientStatus.mobile) devices.push("Mobile");
      if (clientStatus.web) devices.push("Web");
    }

    const deviceStr = devices.length ? devices.join(", ") : "Bilinmiyor";
    const safeStr = isSafe ? "Güvenli (Hesap > 7 Gün)" : "Şüpheli (Yeni Hesap)";

    await this.ctx.logService.send("security", {
      title: "Güvenlik Taraması: Yeni Giriş",
      description: `${member} sunucuya katıldı. Güvenlik taraması yapıldı.`,
      fields: [
        { name: "Hesap Kuruluş", value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`, inline: true },
        { name: "Güvenlik Durumu", value: safeStr, inline: true },
        { name: "Giriş Yapılan Cihaz", value: deviceStr, inline: true }
      ],
      asset: isSafe ? "security_mark" : "ban_alert",
      color: isSafe ? 0x2ecc71 : 0xe74c3c
    });
  }
}
