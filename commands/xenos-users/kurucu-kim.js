const { EmbedBuilder } = require("discord.js");

module.exports = {
  name: "kurucu",
  description: "Sunucunun kurucusunu görürsün!",
  type: 1,
  options: [],

  run: async (client, interaction) => {
    const owner = await interaction.guild.fetchOwner().catch(() => null);
    if (!owner) {
      return interaction.reply({ content: "Sunucu kurucusu bilgisi alınamadı.", ephemeral: true });
    }

    const botName = interaction.guild.members.me?.displayName || client.user.username;

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle(botName)
      .setDescription(`Sunucu kurucusu: **${owner.user.tag}** (<@${owner.id}>)`)
      .setThumbnail(owner.user.displayAvatarURL({ size: 512 }))
      .addFields(
        { name: "Kurucu ID", value: owner.id, inline: true },
        { name: "Oluşturulma", value: `<t:${Math.floor(interaction.guild.createdTimestamp / 1000)}:F>`, inline: true }
      )
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  },
};
