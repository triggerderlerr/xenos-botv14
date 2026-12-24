const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const db = require("../../utils/database/kv");

module.exports = {
  name: "küfür-engel",
  description: "Küfür Engel Sistemini Açıp Kapatırsın!",
  type: 1,
  options: [
    {
      name: "işlem",
      description: "Küfür engel açılsın mı?",
      choices: [
        { name: "Aç", value: "aç" },
        { name: "Kapat", value: "kapat" },
      ],
      type: 3,
      required: true,
    },
  ],

  run: async (client, interaction) => {
    if (
      !interaction.member.permissions.has(PermissionsBitField.Flags.ManageMessages) &&
      !interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)
    ) {
      return interaction.reply({
        content: "Bu komutu kullanmak için **Mesajları Yönet** yetkisine sahip olmalısın!",
        ephemeral: true,
      });
    }

    const işlem = interaction.options.getString("işlem");
    const guildId = interaction.guild.id;

    if (işlem === "aç") {
      db.set(`kufurengel_${guildId}`, "açık");
      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setTitle("Küfür Engel Aktif")
        .setDescription("Küfür içeren mesajlar artık otomatik olarak engellenecek.")
        .setTimestamp();
      return interaction.reply({ embeds: [embed] });
    }

    db.delete(`kufurengel_${guildId}`);
    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle("Küfür Engel Devre Dışı")
      .setDescription("Küfür engel sistemi kapatıldı.")
      .setTimestamp();
    return interaction.reply({ embeds: [embed] });
  },
};
