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

    const prefix = `handledTickets_${interaction.guild.id}_`;
    const entries = db.all().filter((e) => e.id.startsWith(prefix));
    entries.forEach((e) => db.delete(e.id));

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle("Destek İstatistikleri Sıfırlandı")
      .setDescription(`Toplam **${entries.length}** kayıt temizlendi.`)
      .setTimestamp();

    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
