const { PermissionsBitField } = require("discord.js");
const settingsPanel = require("../../utils/helpers/settingsPanel");

module.exports = {
  name: "ucretsiz-oyun",
  description: "Ücretsiz oyun ve Steam indirim takip panelini açar.",
  type: 1,

  run: async (client, interaction) => {
    if (
      interaction.user.id !== interaction.guild.ownerId &&
      !interaction.member.permissions.has(PermissionsBitField.Flags.ManageGuild) &&
      !interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)
    ) {
      return interaction.reply({
        content: "Bu paneli açmak için Sunucuyu Yönet yetkisi gerekiyor.",
        ephemeral: true,
      });
    }

    return interaction.reply({
      ...settingsPanel.renderPanel(interaction.guild, "ucretsiz"),
      ephemeral: true,
    });
  },
};
