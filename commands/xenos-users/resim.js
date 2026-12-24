const axios = require('axios');

module.exports = {
    name: "resim",
    description: "Rastgele kedi/köpek fotoğrafları verir.",
    options: [
      {
        name: "kedi",
        description: "Rastgele kedi fotoğrafları verir.",
        type: 1,
        options: []
      },
      {
        name: "köpek",
        description: "Rastgele köpek fotoğrafları verir.",
        type: 1,
        options: []
      },
    ],
  

  run: async(client, interaction, data) => {

    const command = interaction.options.getSubcommand();

    const errorEmbed = {
      color: 0xEB1C5A,
      title: '**»** Bir Hata Oluştu!',
      description: `**•** Hatanın sebebini bilmiyorum.`
    };

    await interaction.deferReply();

    if (command == "kedi") {

      const cevaplar = [
        "Miyaaav 🐱",
        "Sa krds bn kedi 🐱",
        "Keddy",
        "Bu kediler uzaylı bence.",
        "Ya çen kedi miçin çen?"
      ];

      let cevap = cevaplar[Math.floor(Math.random() * cevaplar.length)];

      try {
        const res = await axios.get(`https://api.thecatapi.com/v1/images/search`, { timeout: 10000 });
        const imgUrl = res.data && res.data[0] && res.data[0].url;
        if (!imgUrl) return interaction.editReply({ embeds: [errorEmbed] });

        return await interaction.editReply({
          embeds: [
            {
              color: 0xEB1C5A,
              author: {
                name: `${client.user.username} • Kedi`,
              },
              title: `**»** ${cevap}`,
              image: {
                url: imgUrl,
              }
            }
          ]
        });
      } catch (err) {
        return interaction.editReply({ embeds: [errorEmbed] });
      }

    } else if (command == "köpek") {

      const cevaplar = [
        "Hav 🐶",
        "Sivas kangalı",
        "Köpke",
        "Ouyn istiyo abisi",
        "Hrrrr 🐶"
      ];

      let cevap = cevaplar[Math.floor(Math.random() * cevaplar.length)];

      try {
        const res = await axios.get(`https://dog.ceo/api/breeds/image/random`, { timeout: 10000 });
        const imgUrl = res.data && res.data.message;
        if (!imgUrl) return interaction.editReply({ embeds: [errorEmbed] });

        return await interaction.editReply({
          embeds: [
            {
              color: 0xEB1C5A,
              author: {
                name: `${client.user.username} • Köpek`,
              },
              title: `**»** ${cevap}`,
              image: {
                url: imgUrl,
              }
            }
          ]
        });
      } catch (err) {
        return interaction.editReply({ embeds: [errorEmbed] });
      }

    }

  }
};