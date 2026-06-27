export class InviteService {
  constructor(ctx) {
    this.ctx = ctx;
    this.invitesCache = new Map();
  }

  async loadInvites(guild) {
    try {
      const invites = await guild.invites.fetch();
      const codeMap = new Map();
      invites.forEach((invite) => {
        codeMap.set(invite.code, invite.uses);
      });
      this.invitesCache.set(guild.id, codeMap);
    } catch (e) {
      this.ctx.logger.warn(`Invite yüklenemedi: ${e.message}`);
    }
  }

  async handleInviteCreate(invite) {
    const guildInvites = this.invitesCache.get(invite.guild.id);
    if (guildInvites) {
      guildInvites.set(invite.code, invite.uses);
    }
  }

  async handleInviteDelete(invite) {
    const guildInvites = this.invitesCache.get(invite.guild.id);
    if (guildInvites) {
      guildInvites.delete(invite.code);
    }
  }

  async handleMemberJoin(member) {
    try {
      const newInvites = await member.guild.invites.fetch();
      const oldInvites = this.invitesCache.get(member.guild.id) || new Map();
      let usedInvite = null;

      for (const [code, invite] of newInvites) {
        const oldUses = oldInvites.get(code) || 0;
        if (invite.uses > oldUses) {
          usedInvite = invite;
          oldInvites.set(code, invite.uses);
          break;
        }
      }

      this.invitesCache.set(member.guild.id, oldInvites);

      if (usedInvite) {
        const inviterId = usedInvite.inviter?.id;
        if (inviterId) {
          const count = this.ctx.store.get(`invites.${inviterId}`, 0) + 1;
          await this.ctx.store.set(`invites.${inviterId}`, count);

          await this.ctx.logService.send("invite", {
            title: "Davet Kullanıldı",
            description: `${member} sunucuya katıldı.`,
            fields: [
              { name: "Davet Eden", value: `<@${inviterId}>`, inline: true },
              { name: "Toplam Davet", value: String(count), inline: true },
              { name: "Kod", value: usedInvite.code, inline: true }
            ],
            asset: "link_mark"
          });
        }
      } else {
        await this.ctx.logService.send("invite", {
          title: "Davet Kullanıldı",
          description: `${member} sunucuya katıldı, ancak davet kodu bulunamadı (Özel URL veya Vanity URL olabilir).`,
          asset: "link_mark"
        });
      }
    } catch (e) {
      this.ctx.logger.warn(`Davet takip hatası: ${e.message}`);
    }
  }
}
