const { createXoxGame } = require("../../utils/helpers/games");

module.exports = {
  name: "xox",
  description: "Arkadaşınla veya bota karşı XOX oynarsın.",
  type: 1,
  options: [
    {
      name: "rakip",
      description: "Meydan okumak istediğin kullanıcı (boş bırakırsan bota karşı oynarsın)",
      type: 6,
      required: false,
    },
    {
      name: "zorluk",
      description: "Bota karşı oynarken zorluk seviyesi",
      type: 3,
      required: false,
      choices: [
        { name: "Kolay", value: "easy" },
        { name: "Orta", value: "medium" },
        { name: "Zor", value: "hard" },
      ],
    },
  ],

  run: async (client, interaction) => {
    const rakip = interaction.options.getUser("rakip");
    const zorluk = interaction.options.getString("zorluk") || "medium";
    return createXoxGame(client, interaction, rakip, zorluk);
  },
};
