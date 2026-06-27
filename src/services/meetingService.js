import { createEmbed, embedTitleWithEmoji } from "../embeds.js";
import { nowIso, toDisplayDate } from "../utils.js";

function meetingId() {
  return Math.random().toString(36).slice(2, 10);
}

export class MeetingService {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async createMeeting(guild, payload) {
    const meeting = {
      id: meetingId(),
      guildId: guild.id,
      createdAt: nowIso(),
      reminded30: false,
      reminded5: false,
      started: false,
      ...payload
    };
    await this.ctx.store.push("meetings", meeting, 300);

    await this.ctx.logService.send("meeting", {
      title: "Yeni Toplanti Planlandi",
      description: payload.title,
      fields: [
        { name: "Tarih", value: toDisplayDate(payload.startsAt), inline: true },
        { name: "Kanal", value: `<#${payload.channelId}>`, inline: true },
        { name: "Katilimcilar", value: payload.roleId ? `<@&${payload.roleId}>` : "Belirtilmedi", inline: true },
        { name: "Toplanti ID", value: meeting.id, inline: true }
      ],
      asset: "meeting_bell"
    });

    return meeting;
  }

  listMeetings(guildId) {
    return this.ctx
      .store
      .get("meetings", [])
      .filter((entry) => entry.guildId === guildId)
      .sort((left, right) => new Date(left.startsAt) - new Date(right.startsAt));
  }

  async deleteMeeting(meetingIdValue) {
    await this.ctx.store.remove("meetings", (entry) => entry.id === meetingIdValue);
  }

  async attendance(guild, meetingIdValue) {
    const meeting = this.listMeetings(guild.id).find((entry) => entry.id === meetingIdValue);
    if (!meeting) {
      return null;
    }

    const channel = guild.channels.cache.get(meeting.channelId);
    const role = meeting.roleId ? guild.roles.cache.get(meeting.roleId) : null;
    const expected = role ? [...role.members.values()] : [];
    const present = expected.filter((member) => member.voice.channelId === channel?.id);
    const absent = expected.filter((member) => member.voice.channelId !== channel?.id);

    return {
      meeting,
      present,
      absent,
      ratio: expected.length ? Math.round((present.length / expected.length) * 100) : 0
    };
  }

  async tick(guild) {
    const meetings = this.listMeetings(guild.id);
    const updated = [];
    for (const meeting of meetings) {
      const startsAt = new Date(meeting.startsAt).getTime();
      const remaining = startsAt - Date.now();
      const role = meeting.roleId ? guild.roles.cache.get(meeting.roleId) : null;
      const channel = guild.channels.cache.get(meeting.channelId);

      if (!meeting.reminded30 && remaining <= 30 * 60 * 1000 && remaining > 29 * 60 * 1000) {
        if (channel?.isTextBased()) {
          await channel.send({
            content: role ? `${role}` : undefined,
            embeds: [
              createEmbed(
                this.ctx,
                embedTitleWithEmoji(this.ctx, "meeting_bell", "Toplanti 30 Dakika Sonra"),
                `${meeting.title} toplantisi 30 dakika sonra baslayacak.`,
                { asset: "meeting_bell" }
              )
            ]
          });
        }
        meeting.reminded30 = true;
      }

      if (!meeting.reminded5 && remaining <= 5 * 60 * 1000 && remaining > 4 * 60 * 1000) {
        if (channel?.isTextBased()) {
          await channel.send({
            content: role ? `${role}` : undefined,
            embeds: [
              createEmbed(
                this.ctx,
                embedTitleWithEmoji(this.ctx, "meeting_bell", "Toplanti 5 Dakika Sonra"),
                `${meeting.title} toplantisi 5 dakika sonra baslayacak.`,
                { asset: "meeting_bell" }
              )
            ]
          });
        }
        meeting.reminded5 = true;
      }

      if (!meeting.started && remaining <= 0) {
        if (channel?.isTextBased()) {
          await channel.send({
            content: role ? `${role}` : undefined,
            embeds: [
              createEmbed(
                this.ctx,
                embedTitleWithEmoji(this.ctx, "meeting_bell", "Toplanti Basliyor"),
                `${meeting.title} toplantisi su an basliyor.`,
                { asset: "meeting_bell" }
              )
            ]
          });
        }
        meeting.started = true;
      }

      updated.push(meeting);
    }

    await this.ctx.store.set("meetings", updated);
  }
}
