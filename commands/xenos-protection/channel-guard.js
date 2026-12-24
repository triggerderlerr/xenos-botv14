const { PermissionsBitField, EmbedBuilder } = require("discord.js");
const db = require("../../utils/database/kv");

module.exports = {
  name: "kanal-koruma",
  description: "Kanal silme, oluşturma ve düzenleme koruma sistemini açar/kapatır.",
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
      db.set(`channelGuard_${guildId}`, true);
      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setTitle("Kanal Koruma Aktif")
        .setDescription(
          "Korunan İşlemler:\n• Kanal Silme & Oluşturma\n• Kanal Adı & İzin Değişikliği\n*(Sunucu sahibi ve bot işlemleri muaftır.)*"
        )
        .setTimestamp();
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    db.delete(`channelGuard_${guildId}`);
    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle("Kanal Koruma Devre Dışı")
      .setDescription("Kanal koruma sistemi kapatıldı.")
      .setTimestamp();
    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};