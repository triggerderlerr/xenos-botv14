const { PermissionsBitField } = require("discord.js");

module.exports = {
  name: "kanal-açıklama",
  description: "Kanal açıklamasını değiştirir.",
  type: 1,
  options: [
    {
      name: "kanal",
      description: "Açıklaması değiştirilecek kanal",
      type: 7,
      required: true,
      channel_types: [0],
    },
    {
      name: "açıklama",
      description: "Yeni kanal açıklaması",
      type: 3,
      required: true,
    },
  ],

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
      return interaction.reply({ content: "Kanalları Yönet Yetkin Yok!", ephemeral: true });
    }

    const kanal = interaction.options.getChannel("kanal");
    const aciklama = interaction.options.getString("açıklama").slice(0, 1024);

    try {
      await kanal.setTopic(aciklama);
      return interaction.reply({
        content: `<#${kanal.id}> kanalının açıklaması güncellendi.`,
        ephemeral: true,
      });
    } catch {
      return interaction.reply({
        content: "Kanal açıklaması güncellenemedi (bot yetkisi yetersiz olabilir).",
        ephemeral: true,
      });
    }
  },
};
