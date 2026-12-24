const { EmbedBuilder } = require("discord.js");

module.exports = {
  name: "avatar",
  description: "Birinin avatarını gösterir.",
  type: 1,
  options: [
    {
      name: "user",
      description: "Avatarına bakmak istediğin kullanıcı (boş bırakırsan kendin)",
      type: 6,
      required: false,
    },
  ],

  run: async (client, interaction) => {
    const user = interaction.options.getUser("user") || interaction.user;
    const url = user.displayAvatarURL({ size: 1024 });

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle(user.username)
      .setImage(url)
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  },
};