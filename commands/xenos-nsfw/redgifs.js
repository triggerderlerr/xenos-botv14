const { OPTIONS, searchMedia } = require("../../utils/helpers/redgifs");

module.exports = {
  name: "redgifs",
  description: "RedGifs üzerinden kategorili NSFW GIF/video gönderir.",
  type: 1,
  options: OPTIONS,

  run: async (client, interaction) => {
    if (!interaction.channel?.nsfw) {
      return interaction.reply({
        content: "**Bu bir NSFW kanalı değil!**",
        ephemeral: true,
      });
    }

    const customQuery = interaction.options.getString("arama")?.trim().slice(0, 50) || "";
    const category = interaction.options.getString("kategori") || "";
    const label = customQuery || category;

    await interaction.deferReply();

    try {
      const items = await searchMedia({ category, customQuery, mediaType: "g" });
      if (!items.length) {
        return interaction.editReply(
          label ? `\`${label}\` için GIF bulunamadı.` : "GIF bulunamadı."
        );
      }
      const picked = items[Math.floor(Math.random() * items.length)];
      return interaction.editReply(`https://www.redgifs.com/watch/${picked.id}`);
    } catch (err) {
      console.error("[redgifs]", err?.response?.data || err.message);
      return interaction.editReply("RedGifs şu an yanıt veremedi, biraz sonra tekrar dene.");
    }
  },
};
