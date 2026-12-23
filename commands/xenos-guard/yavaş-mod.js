const { Client, EmbedBuilder, PermissionsBitField } = require("discord.js");
module.exports = {
  name: "yavaş-mod",
  description: "Kanalın Yavaş Modunu Ayarlarsın!",
  type: 1,
  options: [
    {
      name: "kanal",
      description: "Lütfen bir kanal etiketle!",
      type: 7,
      required: true,
      channel_types: [0],
    },
    {
      name: "saniye",
      description: "Yavaş Modu Kaç Saniye Yapıcaksın?",
      type: 3,
      required: true,
    },
  ],

  run: async (client, interaction) => {
    if (
      !interaction.member.permissions.has(
        PermissionsBitField.Flags.ManageChannels
      )
    )
      return interaction.reply({
        content: "Kanalları Yönet Yetkin Yok!",
        ephemeral: true,
      });
    const kanal2 = interaction.options.getChannel("kanal");
    const raw = interaction.options.getString("saniye");
    const seconds = Number(raw);
    if (!Number.isInteger(seconds) || seconds < 0 || seconds > 21600) {
      return interaction.reply({
        content: "Süre limiti **0** ile **21600** saniye (6 saat) arasında bir tam sayı olmalıdır.",
        ephemeral: true,
      });
    }

    try {
      await kanal2.setRateLimitPerUser(seconds);
      return interaction.reply(
        `Yazma süre limiti **${seconds}** saniye olarak ayarlanmıştır.`
      );
    } catch (err) {
      console.error("[yavaş-mod]", err);
      return interaction.reply({
        content: "Yavaş mod ayarlanırken bir hata oluştu.",
        ephemeral: true,
      });
    }
  },
};
