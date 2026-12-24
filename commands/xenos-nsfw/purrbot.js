const { EmbedBuilder } = require("discord.js");
const axios = require("axios");

const API_BASE = "https://api.purrbot.site/v2/img/nsfw";

const CATEGORY_CHOICES = [
  { name: "Anal", value: "anal" },
  { name: "Blowjob", value: "blowjob" },
  { name: "Cum", value: "cum" },
  { name: "Fuck", value: "fuck" },
  { name: "Neko", value: "neko" },
  { name: "Pussylick", value: "pussylick" },
  { name: "Solo", value: "solo" },
  { name: "Solo Male", value: "solo_male" },
  { name: "Threesome FFF", value: "threesome_fff" },
  { name: "Threesome FFM", value: "threesome_ffm" },
  { name: "Threesome MMF", value: "threesome_mmf" },
  { name: "Yaoi", value: "yaoi" },
  { name: "Yuri", value: "yuri" },
];

async function fetchMedia(category) {
  for (const kind of ["gif", "img"]) {
    try {
      const { data } = await axios.get(`${API_BASE}/${category}/${kind}`, {
        timeout: 10000,
        headers: { "User-Agent": "XenosBot/1.0" },
      });
      if (!data?.error && data?.link) return data.link;
    } catch (err) {
      const status = err?.response?.status;
      if (kind === "gif" && (status === 403 || status === 404)) continue;
      throw err;
    }
  }
  return null;
}

module.exports = {
  name: "purrbot",
  description: "PurrBot API üzerinden kategorili NSFW anime GIF/resim gönderir.",
  type: 1,
  options: [
    {
      name: "kategori",
      description: "Kategori seç",
      type: 3,
      required: true,
      choices: CATEGORY_CHOICES,
    },
  ],

  run: async (client, interaction) => {
    if (!interaction.channel?.nsfw) {
      return interaction.reply({
        content: "**Bu bir NSFW kanalı değil!**",
        ephemeral: true,
      });
    }

    const category = interaction.options.getString("kategori");
    await interaction.deferReply();

    try {
      const link = await fetchMedia(category);
      if (!link) {
        return interaction.editReply(`\`${category}\` için içerik bulunamadı.`);
      }

      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setImage(link)
        .setFooter({ text: `PurrBot • ${category}` });
      return interaction.editReply({ embeds: [embed] });
    } catch (err) {
      console.error("[purrbot]", err?.response?.data || err.message);
      return interaction.editReply("PurrBot API şu an yanıt veremedi, biraz sonra tekrar dene.");
    }
  },
};
