const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const db = require("../../utils/database/kv");

module.exports = {
  name: "anti-spam",
  description: "Sunucuda spam mesajlarını engeller.",
  type: 1,
  options: [
    {
      name: "işlem",
      description: "Anti spam açılsın mı?",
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
      db.set(`antispam_${guildId}`, "açık");
      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setTitle("Spam Engel Aktif")
        .setDescription("Spam mesajlar artık otomatik olarak engellenecek.")
        .setTimestamp();
      return interaction.reply({ embeds: [embed] });
    }

    db.delete(`antispam_${guildId}`);
    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle("Spam Engel Devre Dışı")
      .setDescription("Spam engel sistemi kapatıldı.")
      .setTimestamp();
    return interaction.reply({ embeds: [embed] });
  },
};