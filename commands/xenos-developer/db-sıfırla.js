const db = require("../../utils/database/kv");

module.exports = {
  name: "db-sıfırla",
  description: "Sunucuya ait tüm verileri sıfırlar!",
  type: 1,
  default_member_permissions: "8",
  options: [],

  run: async (client, interaction) => {
    if (interaction.user.id !== interaction.guild.ownerId)
      return interaction.reply({
        content: "Bu komutu kullanabilmek için sunucu sahibi olmalısın.",
        ephemeral: true,
      });

    const guildId = interaction.guild.id;
    const keys = db.all().filter(
      (entry) =>
        entry.id.endsWith(`_${guildId}`) ||
        entry.id.includes(`_${guildId}_`)
    );
    keys.forEach((entry) => db.delete(entry.id));

    interaction.reply({ content: "Veritabanı başarıyla sıfırlandı.", ephemeral: true });
  },
};
