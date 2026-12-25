const { createDuelGame } = require("../../utils/helpers/games");

module.exports = {
  name: "duello",
  description: "Arkadaşınla veya bota karşı sıra tabanlı düello oynarsın.",
  type: 1,
  options: [
    {
      name: "rakip",
      description: "Düello davet etmek istediğin kullanıcı (boş bırakırsan bota karşı oynarsın)",
      type: 6,
      required: false,
    },
  ],

  run: async (client, interaction) => {
    const rakip = interaction.options.getUser("rakip");
    return createDuelGame(client, interaction, rakip);
  },
};
