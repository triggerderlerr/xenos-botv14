const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const db = require("../../utils/database/kv");

module.exports = {
  name: "destek-stat-sıfırla",
  description: "Tüm ticket istatistiklerini sıfırlar.",
  type: 1,
  options: [],

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return interaction.reply({
        content: "Bu komutu kullanabilmek için `Yönetici` yetkisine sahip olmanız gerekiyor.",
        ephemeral: true,
      });
    }

    const members = interaction.guild.members.cache;
    for (const member of members.values()) {
      db.delete(`handledTickets_${interaction.guild.id}_${member.id}`);
    }

    const embed = new EmbedBuilder()
      .setColor("#ff0000")
      .setTitle("Destek İstatistikleri Sıfırlandı")
      .setDescription("Tüm ticket istatistikleri başarıyla sıfırlandı.")
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  },
};
