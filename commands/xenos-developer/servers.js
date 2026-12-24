const { EmbedBuilder } = require("discord.js");
const config = require("../../utils/constants/config.json");

module.exports = {
  name: "sunucular",
  description: "Botun olduğu sunucuları gösterir.",
  type: 1,
  default_member_permissions: "0",

  run: async (client, interaction) => {
    if (interaction.user.id !== (process.env.OWNER_ID || config.owner)) {
      return interaction.reply({ content: "Bunun için gerekli yetkiniz bulunmuyor!", ephemeral: true });
    }

    const guilds = [...client.guilds.cache.values()];
    const lines = guilds.map((g, i) => `**${i + 1}.** ${g.name} — \`${g.id}\``);
    let description = lines.join("\n") || "Sunucu bulunamadı.";
    if (description.length > 3900) {
      description = `${description.slice(0, 3850)}\n…ve daha fazlası`;
    }

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle(`Sunucu Listesi (${guilds.length})`)
      .setDescription(description)
      .setTimestamp();

    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
