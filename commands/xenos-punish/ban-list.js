const { EmbedBuilder, PermissionsBitField } = require("discord.js");

module.exports = {
  name: "ban-list",
  description: "Banlı Olan Kullanıcıları Görürsün!",
  type: 1,
  options: [],

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.BanMembers)) {
      return interaction.reply({ content: "Üyeleri Yasakla yetkin yok!", ephemeral: true });
    }

    await interaction.deferReply();

    try {
      const collection = await interaction.guild.bans.fetch();
      if (collection.size === 0) {
        const embed = new EmbedBuilder()
          .setDescription("Sunucunuzda banlanan kimse yok.")
          .setColor("#2B2D31")
          .setTitle(`${interaction.guild.name} - Ban Listesi`)
          .setTimestamp();
        return interaction.editReply({ embeds: [embed] });
      }

      const data = collection
        .map((mr) => `\`${mr.user.username} - ${mr.user.id}\``)
        .slice(0, 60)
        .join(", ")
        .slice(0, 4000);

      const embed = new EmbedBuilder()
        .setTitle(`${interaction.guild.name} - Ban Listesi (${collection.size})`)
        .setColor("#2B2D31")
        .setDescription(data)
        .setTimestamp();
      return interaction.editReply({ embeds: [embed] });
    } catch {
      return interaction.editReply({ content: "Ban listesi alınamadı (yetki yetersiz olabilir)." });
    }
  },
};
