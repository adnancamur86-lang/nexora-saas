import { SlashCommandBuilder, PermissionFlagsBits } from "discord.js";

export default {
  data: new SlashCommandBuilder()
    .setName("ticket-panel")
    .setDescription("Başvuru panelini kanala gönderir.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(ctx, interaction) {
    await ctx.ticketService.sendPanel(interaction.channel);
    return interaction.reply({
      content: "Başvuru paneli başarıyla gönderildi.",
      flags: 64
    });
  }
};
