const Discord = require('discord.js');
const axios = require('axios');

module.exports = {
  name: "nsfw",
  description: "NSFW İçerik Yollar!",
  type: 1,
  options: [
    {
      name: "çeşit",
      description: "Yapılacak işlemi seçin!",
      type: 3,
      required: true,
      choices: [
        { name: 'Pussy', value: 'pussy' },
        { name: 'Ass', value: 'ass' },
        { name: 'Porn Gif', value: 'pgif' },
        { name: 'Boobs', value: 'boobs' },
        { name: 'Thigh', value: 'thigh' },
        { name: 'Anal', value: 'anal' },
        { name: '4k', value: '4k' },
        { name: 'Blowjob', value: 'blowjob' },
        { name: 'Gonewild', value: 'gonewild' },
        { name: 'Hass', value: 'hass' },
        { name: 'Feet', value: 'feet' },
      ],
    },
  ],

  run: async (client, interaction) => {
    const işlem = interaction.options.getString('çeşit');

    if (!interaction.channel?.nsfw) {
      return interaction.reply({ content: "**Bu bir NSFW kanalı değil!**", ephemeral: true });
    }

    await interaction.deferReply();

    try {
      const response = await axios.get('https://nekobot.xyz/api/image', {
        params: { type: işlem },
        timeout: 10000,
      });

      const imageUrl = response.data?.message;
      if (!imageUrl) {
        return interaction.editReply("İçerik alınamadı, biraz sonra tekrar dene.");
      }

      const pgif = new Discord.EmbedBuilder()
        .setTitle('Enjoy :smiling_imp:')
        .setImage(imageUrl)
        .setColor("#2B2D31");

      return interaction.editReply({ embeds: [pgif] });
    } catch (err) {
      console.error(err);
      return interaction.editReply("Bir hata oluştu! Lütfen daha sonra tekrar deneyin.");
    }
  }
};
