const { EmbedBuilder } = require("discord.js");
const { OPTIONS, searchMedia } = require("../../utils/helpers/redgifs");

module.exports = {
  name: "redgifs-img",
  description: "RedGifs üzerinden kategorili NSFW resim gönderir.",
  type: 1,
  options: OPTIONS,

  run: async (client, interaction) => {
    if (!interaction.channel?.nsfw) {
      return interaction.reply({
        content: "**Bu bir NSFW kanalı değil!**",
        ephemeral: true,
      });
    }

    const query =
      interaction.options.getString("arama")?.trim().slice(0, 50) ||
      interaction.options.getString("kategori") ||
      "";

    await interaction.deferReply();

    try {
      const items = await searchMedia(query, "i");
      if (!items.length) {
        return interaction.editReply(
          query ? `\`${query}\` için resim bulunamadı.` : "Resim bulunamadı."
        );
      }

      const picked = items[Math.floor(Math.random() * items.length)];
      const imageUrl = picked.urls?.hd || picked.urls?.sd || picked.urls?.poster;
      if (!imageUrl) {
        return interaction.editReply(`https://www.redgifs.com/watch/${picked.id}`);
      }

      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setImage(imageUrl)
        .setFooter({ text: query ? `Kategori: ${query}` : "RedGifs" });
      return interaction.editReply({ embeds: [embed] });
    } catch (err) {
      console.error("[redgifs-img]", err?.response?.data || err.message);
      return interaction.editReply("RedGifs şu an yanıt veremedi, biraz sonra tekrar dene.");
    }
  },
};
