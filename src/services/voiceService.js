import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits
} from "discord.js";
import { createEmbed, embedTitleWithEmoji } from "../embeds.js";
import { buttonEmoji } from "../emojis.js";
import { toDisplayDate } from "../utils.js";

export class VoiceService {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async handleVoiceUpdate(oldState, newState) {
    const member = newState.member ?? oldState.member;
    if (!member || member.user.bot) {
      return;
    }

    await this.ctx.store.set(`activity.voice.${member.id}`, {
      channelId: newState.channelId ?? oldState.channelId ?? null,
      updatedAt: new Date().toISOString()
    });

    const staffRoleId = this.ctx.store.get("settings.staffRoleId");
    const isStaff = staffRoleId ? member.roles.cache.has(staffRoleId) : member.permissions.has(PermissionFlagsBits.MoveMembers);
    if (isStaff) {
      await this.ctx.store.set(`staffVoice.${member.id}`, {
        channelId: newState.channelId ?? null,
        updatedAt: new Date().toISOString()
      });
    }

    if (oldState.channelId === newState.channelId) {
      return;
    }

    const description = !oldState.channelId
      ? `${member} ${newState.channel} kanalina girdi.`
      : !newState.channelId
        ? `${member} ${oldState.channel} kanalindan cikti.`
        : `${member} ${oldState.channel} kanalindan ${newState.channel} kanalina tasindi.`;

    await this.ctx.logService.send("voice", {
      title: "Ses Hareketi",
      description,
      asset: "voice_ring"
    });
  }

  async sendWaitPanel(channel) {
    const message = await channel.send({
      embeds: [
        createEmbed(
          this.ctx,
          embedTitleWithEmoji(this.ctx, "voice_ring", "Yetkili Cagirma"),
          `${this.ctx.store.get("settings.theme.brandName")} sunucumuza hos geldiniz.\n\nHizlica kayit olmak icin alttaki butona basarak yetkililerimize haber verebilirsiniz.`,
          {
            asset: "voice_ring",
            image: this.ctx.store.get("settings.theme.panelImageUrl") ?? null
          }
        )
      ],
      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("waitpanel:call")
            .setLabel("Mulakattayim")
            .setStyle(ButtonStyle.Success)
            .setEmoji(buttonEmoji(this.ctx, "voice_ring"))
        )
      ]
    });
    return message;
  }

  async triggerWaitCall(interaction) {
    const member = interaction.member;
    const existing = this.ctx.store.get(`waitQueue.${member.id}`, null);
    const cooldownMinutes = this.ctx.store.get("settings.waitSystem.cooldownMinutes", 15);
    const waitDurationMinutes = this.ctx.store.get("settings.waitSystem.waitDurationMinutes", 15);
    const waitingVoiceId = this.ctx.store.get("settings.supportWaitingChannelId");
    const waitingVoice = waitingVoiceId ? interaction.guild.channels.cache.get(waitingVoiceId) : null;

    if (existing && new Date(existing.nextAllowedAt).getTime() > Date.now()) {
      const calmUrl = this.ctx.store.get("settings.waitSystem.calmUrl");
      return interaction.reply({
        embeds: [
          createEmbed(
            this.ctx,
            embedTitleWithEmoji(this.ctx, "support_ping", "Tekrar Yetkililere Bildirim Gondermek Icin Kalan Sure"),
            `${Math.ceil((new Date(existing.nextAllowedAt).getTime() - Date.now()) / 60000)} dakika`,
            {
              asset: "support_ping",
              image: this.ctx.store.get("settings.theme.calmGifUrl") ?? null
            }
          )
        ],
        components: [
          new ActionRowBuilder().addComponents(
            new ButtonBuilder().setLabel("Rahatlaa").setStyle(ButtonStyle.Link).setURL(calmUrl)
          )
        ],
        flags: 64
      });
    }

    if (waitingVoice?.type === ChannelType.GuildVoice && member.voice.channelId !== waitingVoice.id) {
      await member.voice.setChannel(waitingVoice, "Yetkili cagirma sistemi").catch(() => null);
    }

    const nextAllowedAt = new Date(Date.now() + cooldownMinutes * 60 * 1000).toISOString();
    const expiresAt = new Date(Date.now() + waitDurationMinutes * 60 * 1000).toISOString();
    await this.ctx.store.set(`waitQueue.${member.id}`, {
      requestedAt: new Date().toISOString(),
      nextAllowedAt,
      expiresAt
    });

    const supportRoleId = this.ctx.store.get("settings.supportRoleId") ?? this.ctx.store.get("settings.staffRoleId");
    const notifyChannelId = this.ctx.store.get("settings.supportNotifyChannelId") ?? interaction.channelId;
    const notifyChannel = await this.ctx.client.channels.fetch(notifyChannelId).catch(() => null);
    if (notifyChannel?.isTextBased()) {
      await notifyChannel.send(
        `${member} adli kisi ${toDisplayDate(new Date())} zamaninda butona basti! Mulakatta kayit icin sizi bekliyor. ${supportRoleId ? `<@&${supportRoleId}>` : ""}`
      );
    }

    await this.ctx.logService.send("ticketStaff", {
      title: "Yetkililere Bildirim Gonderildi",
      description: `${member} mulakat icin yetkili cagirdi.`,
      fields: [
        { name: "Bekleme KanalÄ±", value: waitingVoice ? `${waitingVoice}` : "Tanimli degil", inline: true },
        { name: "Sonraki Cagri", value: toDisplayDate(nextAllowedAt), inline: true }
      ],
      asset: "voice_ring"
    });

    return interaction.reply({
      embeds: [
        createEmbed(
          this.ctx,
          embedTitleWithEmoji(this.ctx, "voice_ring", this.ctx.store.get("settings.theme.brandName")),
          `Yetkililere bildirimin gonderildi!\nMerhaba hos geldin! ${member.displayName}\nBu sirada mulakat kanalina gecis saglayip bekleyebilirsin.`,
          {
            asset: "voice_ring",
            image: this.ctx.store.get("settings.theme.panelImageUrl") ?? null
          }
        )
      ],
      flags: 64
    });
  }

  async moveToMyChannel(interaction, member) {
    const callerChannel = interaction.member.voice.channel;
    if (!callerChannel) {
      return { ok: false, reason: "Once bir ses kanalinda olman gerekiyor." };
    }

    if (!member.voice.channel) {
      return { ok: false, reason: "Tasiyacagin kullanici seste degil." };
    }

    await member.voice.setChannel(callerChannel, `${interaction.user.tag} tarafindan cekildi`);
    return { ok: true, channel: callerChannel };
  }

  async moveToSpecificChannel(member, channel, reason = "Yetkili tarafindan tasindi") {
    if (!member.voice.channel) {
      return { ok: false, reason: "Kullanici seste degil." };
    }

    await member.voice.setChannel(channel, reason);
    return { ok: true };
  }

  async lockChannel(channel) {
    await channel.permissionOverwrites.edit(channel.guild.roles.everyone, {
      SendMessages: false,
      Connect: false
    });
  }

  async unlockChannel(channel) {
    await channel.permissionOverwrites.edit(channel.guild.roles.everyone, {
      SendMessages: null,
      Connect: null
    });
  }

  async createPrivateRoom(guild, owner, name, extraMembers = []) {
    const channel = await guild.channels.create({
      name,
      type: ChannelType.GuildVoice,
      parent: this.ctx.store.get("settings.categories.privateVoiceCategoryId") ?? undefined,
      permissionOverwrites: [
        {
          id: guild.roles.everyone.id,
          deny: [PermissionFlagsBits.Connect, PermissionFlagsBits.ViewChannel]
        },
        {
          id: owner.id,
          allow: [
            PermissionFlagsBits.Connect,
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.Speak,
            PermissionFlagsBits.Stream
          ]
        },
        ...extraMembers.map((member) => ({
          id: member.id,
          allow: [
            PermissionFlagsBits.Connect,
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.Speak,
            PermissionFlagsBits.Stream
          ]
        }))
      ]
    });

    await this.ctx.store.push(
      "customRooms",
      {
        id: channel.id,
        ownerId: owner.id,
        createdAt: new Date().toISOString(),
        memberIds: [owner.id, ...extraMembers.map((member) => member.id)]
      },
      100
    );

    return channel;
  }

  getStaffSnapshot(guild) {
    const roleId = this.ctx.store.get("settings.staffRoleId");
    const role = roleId ? guild.roles.cache.get(roleId) : null;
    const members = role ? [...role.members.values()] : [];
    const voice = members.filter((member) => member.voice.channel);
    const notVoice = members.filter((member) => !member.voice.channel);
    const activity = this.ctx.store.get("activity.voice", {});
    const active = members.filter((member) => {
      const updatedAt = activity[member.id]?.updatedAt;
      return updatedAt && Date.now() - new Date(updatedAt).getTime() < 24 * 60 * 60 * 1000;
    });

    return { members, voice, notVoice, active };
  }

  async sendStaffPanel(interaction) {
    const snapshot = this.getStaffSnapshot(interaction.guild);
    await interaction.reply({
      embeds: [
        createEmbed(
          this.ctx,
          embedTitleWithEmoji(this.ctx, "voice_ring", "Yetkili Aktiflik"),
          "",
          {
            asset: "voice_ring",
            fields: [
              { name: "Toplam Yetkili", value: String(snapshot.members.length), inline: false },
              { name: "Seste Olan Yetkili", value: String(snapshot.voice.length), inline: false },
              { name: "Seste Olmayan Yetkili", value: String(snapshot.notVoice.length), inline: false },
              { name: "Aktif Yetkili", value: String(snapshot.active.length), inline: false }
            ]
          }
        )
      ],
      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("staffpanel:call")
            .setLabel("Yetkilileri Sese Cagir")
            .setStyle(ButtonStyle.Success)
            .setEmoji(buttonEmoji(this.ctx, "voice_ring"))
        )
      ]
    });
  }

  async callInactiveStaff(interaction) {
    const snapshot = this.getStaffSnapshot(interaction.guild);
    let success = 0;
    const title = `${this.ctx.store.get("settings.theme.brandName")} sunucusunda aktiflik mesajÄ±`;
    const content = `Selamlar,\nBu mesaj sana ${interaction.user} tarafindan ${this.ctx.store.get("settings.theme.brandName")} isimli sunucudan yollanmaktadir.\nSunucumuzun yetkilisi olarak aktifligini arttirmani ve sese gecmeni rica ediyoruz.`;

    for (const member of snapshot.notVoice) {
      if (member.user.bot) {
        continue;
      }
      const sent = await member.send({
        embeds: [
          createEmbed(this.ctx, "Otomatik Aktiflik mesaji", content, {
            asset: "dm_mail",
            image: this.ctx.store.get("settings.theme.panelThumbnailUrl") ?? null
          })
        ]
      }).catch(() => null);
      if (sent) {
        success += 1;
      }
    }

    return {
      success,
      notVoice: snapshot.notVoice.map((member) => member.toString()),
      active: snapshot.active.map((member) => member.toString())
    };
  }

  getStaffVoiceSummary(guild) {
    return this.getStaffSnapshot(guild).voice.map((member) => ({
      member,
      channel: member.voice.channel
    }));
  }
}
