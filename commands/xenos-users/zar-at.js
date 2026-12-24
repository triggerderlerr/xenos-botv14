const { EmbedBuilder } = require("discord.js");

const DICE_FACES = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];

module.exports = {
  name: "zar",
  description: "Senin için bir zar fırlatır.",
  type: 1,
  options: [],

  run: async (client, interaction) => {
    const roll = Math.floor(Math.random() * 6) + 1;
    const face = DICE_FACES[roll - 1];

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: `${interaction.user.username} zar attı`,
        iconURL: interaction.user.displayAvatarURL(),
      })
      .setDescription(`🎲 Sonuç: **${roll}** ${face}`)
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  },
};