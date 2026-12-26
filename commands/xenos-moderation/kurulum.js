const { PermissionsBitField } = require("discord.js");
const settingsPanel = require("../../utils/helpers/settingsPanel");

module.exports = {
  name: "kurulum",
  description: "Bot sistemlerini buton ve menülerle tek yerden ayarlar.",
  type: 1,
  options: [
    {
      name: "sekme",
      description: "Açılacak başlangıç sekmesi",
      type: 3,
      required: false,
      choices: [
        { name: "Koruma", value: "koruma" },
        { name: "Log ve Karşılama", value: "log" },
        { name: "Destek ve Ceza", value: "destek" },
        { name: "Ücretsiz Oyunlar", value: "oyunlar_free" },
        { name: "İndirimler", value: "oyunlar_deals" },
        { name: "Diğer", value: "diger" },
      ],
    },
  ],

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

    const tab = interaction.options.getString("sekme") || "koruma";
    return interaction.reply({
      ...settingsPanel.renderPanel(interaction.guild, tab),
      ephemeral: true,
    });
  },
};
