const { EmbedBuilder, PermissionsBitField } = require("discord.js");

module.exports = {
  name: "oylama",
  description: "Oylama Yaparsın!",
  type: 1,
  options: [
    {
      name: "içerik",
      description: "Oylama Seçeneğini Gir!",
      type: 3,
      required: true,
    },
  ],

  run: async (client, interaction) => {
    if (
      !interaction.member.permissions.has(PermissionsBitField.Flags.ManageMessages) &&
      !interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)
    ) {
      return interaction.reply({ content: "Mesajları Yönet yetkin yok!", ephemeral: true });
    }

    const oylama = interaction.options.getString("içerik");
    const embed = new EmbedBuilder()
      .setTitle(`${interaction.guild.name} - Oylama Sistemi!`)
      .setDescription(`Oylama: **${oylama}**`)
      .setColor("#2B2D31")
      .setTimestamp();

    try {
      const mesaj = await interaction.channel.send({ embeds: [embed] });
      await interaction.reply({ content: "Oylama başarıyla oluşturuldu.", ephemeral: true });
      await mesaj.react("✅").catch(() => {});
      await mesaj.react("❌").catch(() => {});
    } catch {
      return interaction.reply({
        content: "Oylama gönderilemedi (kanal izinlerini kontrol et).",
        ephemeral: true,
      }).catch(() => {});
    }
  },
};
