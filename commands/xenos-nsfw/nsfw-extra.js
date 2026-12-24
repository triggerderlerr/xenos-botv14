const Discord = require('discord.js');
const axios = require('axios');

module.exports = {
  name: "nsfw-a",
  description: "NSFW Anime İçerik Yollar!",
  type: 1,
  options: [
    {
      name: "çeşit",
      description: "Yapılacak işlemi seçin!",
      type: 3,
      required: true,
      choices: [
        { name: 'Paizuri', value: 'paizuri' },
        { name: 'Lewdneko', value: 'lewdneko' },
        { name: 'Hthigh', value: 'hthigh' },
        { name: 'Hmidriff', value: 'hmidriff' },
        { name: 'Hkitsune', value: 'hkitsune' },
        { name: 'Hentai Anal', value: 'hentai_anal' },
        { name: 'Futa', value: 'futa' },
        { name: 'Hentai Gif', value: 'hentai' },
        { name: 'Hyuri', value: 'hyuri' },
      ],
    },
  ],

  run: async (client, interaction) => {
    const işlem = interaction.options.getString('çeşit');

    // NSFW kanal kontrolü
    if (interaction.channel.nsfw) {
      try {
        const response = await axios.get('https://nekobot.xyz/api/image', {
          params: { type: işlem },
          timeout: 10000,
        });
        
        const pgif = new Discord.EmbedBuilder()
          .setTitle('Enjoy :smiling_imp:')
          .setImage(response.data?.message)
          .setColor("#2B2D31");
        
        interaction.reply({ embeds: [pgif] });
      } catch (err) {
        console.error(err);
        interaction.reply("Bir hata oluştu! Lütfen daha sonra tekrar deneyin.");
      }
    } else {
      interaction.reply("**Bu bir NSFW kanalı değil!**");
    }
  }
};
