const { createDuelGame } = require("../../utils/helpers/games");

module.exports = {
  name: "duello",
  description: "Butonlu taktiksel düello oynarsın — arkadaşına veya bota karşı!",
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
