import { SlashCommandBuilder, PermissionFlagsBits, ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import { createEmbed } from "../embeds.js";

export default {
  data: new SlashCommandBuilder()
    .setName("kurulum")
    .setDescription("Shivers Bot YÃ¶netim Paneli")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction, ctx) {
    const embed = createEmbed(ctx, "Shivers Bot YÃ¶netim Paneli",
      "AÅŸaÄŸÄ±dan kategori seÃ§in. **Botu Yeniden BaÅŸlat** sadece bot sahibi iÃ§indir.",
      { footer: "Bilgi Sistemi" }
    );

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("setup_roles")
        .setLabel("Roller")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("setup_channels")
        .setLabel("Kanallar")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("setup_links")
        .setLabel("Linkler")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("setup_visuals")
        .setLabel("GÃ¶rseller")
        .setStyle(ButtonStyle.Secondary)
    );

    const row2 = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("setup_ticket_visual")
        .setLabel("Ticket GÃ¶rseli")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("setup_restart")
        .setLabel("Botu Yeniden BaÅŸlat")
        .setStyle(ButtonStyle.Danger)
    );

    await interaction.reply({ embeds: [embed], components: [row, row2], flags: 64 });
  }
};
