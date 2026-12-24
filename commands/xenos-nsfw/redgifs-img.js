const { EmbedBuilder } = require("discord.js");
const config = require("../../utils/constants/config.json");
const { OPTIONS, searchMedia } = require("../../utils/helpers/redgifs");

module.exports = {
  name: "redgifs-img",
  description: "RedGifs üzerinden kategorili NSFW resim gönderir.",
  type: 1,
  default_member_permissions: "0",
  options: OPTIONS,

  run: async (client, interaction) => {
    const ownerId = process.env.OWNER_ID || config.owner;
    if (interaction.user.id !== ownerId) {
      return interaction.reply({
        content: "❌ Bu komutu yalnızca bot sahibi kullanabilir.",
        ephemeral: true,
      });
    }

    if (!interaction.channel?.nsfw) {
      return interaction.reply({
        content: "**Bu bir NSFW kanalı değil!**",
        ephemeral: true,
      });
    }

    const customQuery = interaction.options.getString("arama")?.trim().slice(0, 50) || "";
    const category = interaction.options.getString("kategori") || "";
    const label = customQuery || category;

    await interaction.deferReply({ ephemeral: true });

    try {
      const items = await searchMedia({ category, customQuery, mediaType: "i" });
      const withImage = items.filter(
        (item) => item?.urls?.hd || item?.urls?.sd || item?.urls?.poster
      );
      if (!withImage.length) {
        return interaction.editReply(
          label ? `\`${label}\` için resim bulunamadı.` : "Resim bulunamadı."
        );
      }

      const picked = withImage[Math.floor(Math.random() * withImage.length)];
      const imageUrl = picked.urls.hd || picked.urls.sd || picked.urls.poster;

      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setImage(imageUrl)
        .setFooter({ text: label ? `Kategori: ${label}` : "RedGifs" });
      return interaction.editReply({ embeds: [embed] });
    } catch (err) {
      console.error("[redgifs-img]", err?.response?.data || err.message);
      return interaction.editReply("RedGifs şu an yanıt veremedi, biraz sonra tekrar dene.");
    }
  },
};
