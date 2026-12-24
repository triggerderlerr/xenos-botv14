const { PermissionsBitField, EmbedBuilder } = require("discord.js");
const db = require("../../utils/database/kv");

module.exports = {
  name: "rol-koruma",
  description: "Rol silme koruma sistemini açar veya kapatır.",
  type: 1,
  options: [
    {
      name: "işlem",
      description: "Koruma sistemini açmak/kapatmak için seçim yapın.",
      type: 3,
      required: true,
      choices: [
        { name: "Aç", value: "aç" },
        { name: "Kapat", value: "kapat" },
      ],
    },
  ],

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return interaction.reply({
        content: "Bu komutu kullanmak için Yönetici yetkisine sahip olmalısın!",
        ephemeral: true,
      });
    }

    const işlem = interaction.options.getString("işlem");
    const guildId = interaction.guild.id;

    if (işlem === "aç") {
      db.set(`roleGuard_${guildId}`, true);
      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setTitle("Rol Koruma Aktif")
        .setDescription("Yetkisiz silinen roller aynı izin ve renkleriyle otomatik yeniden oluşturulur.\n*(Sunucu sahibi ve bot işlemleri muaftır.)*")
        .setTimestamp();
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    db.delete(`roleGuard_${guildId}`);
    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle("Rol Koruma Devre Dışı")
      .setDescription("Rol koruma sistemi kapatıldı.")
      .setTimestamp();
    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};