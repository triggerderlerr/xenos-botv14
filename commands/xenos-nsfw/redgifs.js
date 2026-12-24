const { EmbedBuilder } = require("discord.js");
const axios = require("axios");

const API_BASE = "https://api.redgifs.com/v2";
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

const CATEGORY_CHOICES = [
  { name: "Amateur", value: "amateur" },
  { name: "Anal", value: "anal" },
  { name: "Asian", value: "asian" },
  { name: "Ass", value: "ass" },
  { name: "BBW", value: "bbw" },
  { name: "Big Ass", value: "big ass" },
  { name: "Big Tits", value: "big tits" },
  { name: "Blonde", value: "blonde" },
  { name: "Blowjob", value: "blowjob" },
  { name: "Boobs", value: "boobs" },
  { name: "Brunette", value: "brunette" },
  { name: "Cosplay", value: "cosplay" },
  { name: "Cumshot", value: "cumshot" },
  { name: "Ebony", value: "ebony" },
  { name: "Feet", value: "feet" },
  { name: "Hardcore", value: "hardcore" },
  { name: "Latina", value: "latina" },
  { name: "Lesbian", value: "lesbian" },
  { name: "Lingerie", value: "lingerie" },
  { name: "MILF", value: "milf" },
  { name: "PAWG", value: "pawg" },
  { name: "Petite", value: "petite" },
  { name: "POV", value: "pov" },
  { name: "Pussy", value: "pussy" },
  { name: "Redhead", value: "redhead" },
];

let cachedToken = null;
let tokenFetchedAt = 0;

async function getToken(forceRefresh = false) {
  if (!forceRefresh && cachedToken && Date.now() - tokenFetchedAt < TOKEN_TTL_MS) {
    return cachedToken;
  }
  const { data } = await axios.get(`${API_BASE}/auth/temporary`, {
    timeout: 10000,
    headers: { "User-Agent": "XenosBot/1.0" },
  });
  if (!data?.token) throw new Error("RedGifs geçici token alınamadı.");
  cachedToken = data.token;
  tokenFetchedAt = Date.now();
  return cachedToken;
}

async function searchMedia(query, mediaType) {
  const params = { count: 25, order: "trending" };
  if (query) params.search_text = query;
  if (mediaType === "g" || mediaType === "i") params.type = mediaType;

  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await getToken(attempt === 1);
    try {
      const { data } = await axios.get(`${API_BASE}/gifs/search`, {
        params,
        timeout: 10000,
        headers: {
          Authorization: `Bearer ${token}`,
          "User-Agent": "XenosBot/1.0",
        },
      });
      return Array.isArray(data?.gifs) ? data.gifs : [];
    } catch (err) {
      if (attempt === 0 && err?.response?.status === 401) continue;
      throw err;
    }
  }
  return [];
}

function isImageItem(item, requestedType) {
  if (requestedType === "i" || item?.type === 2) return true;
  const candidate = item?.urls?.hd || item?.urls?.sd || "";
  return /\.(jpe?g|png|webp)(\?|$)/i.test(candidate);
}

module.exports = {
  name: "redgifs",
  description: "RedGifs üzerinden kategorili NSFW GIF veya resim gönderir.",
  type: 1,
  options: [
    {
      name: "kategori",
      description: "Kategori seç",
      type: 3,
      required: false,
      choices: CATEGORY_CHOICES,
    },
    {
      name: "tür",
      description: "GIF/video mu yoksa resim mi?",
      type: 3,
      required: false,
      choices: [
        { name: "Tümü (GIF + Resim)", value: "all" },
        { name: "GIF / Video", value: "g" },
        { name: "Resim", value: "i" },
      ],
    },
    {
      name: "arama",
      description: "Listede olmayan özel etiket yaz",
      type: 3,
      required: false,
    },
  ],

  run: async (client, interaction) => {
    if (!interaction.channel?.nsfw) {
      return interaction.reply({
        content: "**Bu bir NSFW kanalı değil!**",
        ephemeral: true,
      });
    }

    const customQuery = interaction.options.getString("arama")?.trim().slice(0, 50);
    const category = interaction.options.getString("kategori");
    const query = customQuery || category || "";
    const mediaType = interaction.options.getString("tür") || "all";

    await interaction.deferReply();

    try {
      const items = await searchMedia(query, mediaType);
      if (!items.length) {
        return interaction.editReply(
          query ? `\`${query}\` için sonuç bulunamadı.` : "Sonuç bulunamadı."
        );
      }

      const picked = items[Math.floor(Math.random() * items.length)];
      const watchUrl = `https://www.redgifs.com/watch/${picked.id}`;

      if (isImageItem(picked, mediaType)) {
        const imageUrl = picked.urls?.hd || picked.urls?.sd || picked.urls?.poster;
        if (imageUrl) {
          const embed = new EmbedBuilder()
            .setColor("#2B2D31")
            .setImage(imageUrl)
            .setFooter({ text: query ? `Kategori: ${query}` : "RedGifs" });
          return interaction.editReply({ embeds: [embed] });
        }
      }

      return interaction.editReply(watchUrl);
    } catch (err) {
      console.error("[redgifs]", err?.response?.data || err.message);
      return interaction.editReply("RedGifs şu an yanıt veremedi, biraz sonra tekrar dene.");
    }
  },
};
