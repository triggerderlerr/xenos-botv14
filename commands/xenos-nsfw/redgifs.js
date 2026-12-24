const axios = require("axios");

const API_BASE = "https://api.redgifs.com/v2";
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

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

async function searchGifs(query) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await getToken(attempt === 1);
    try {
      const { data } = await axios.get(`${API_BASE}/gifs/search`, {
        params: { search_text: query, count: 25, order: "trending" },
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

module.exports = {
  name: "redgifs",
  description: "RedGifs üzerinden NSFW GIF gönderir.",
  type: 1,
  options: [
    {
      name: "etiket",
      description: "Aranacak etiket (örn. solo, amateur)",
      type: 3,
      required: true,
    },
  ],

  run: async (client, interaction) => {
    if (!interaction.channel?.nsfw) {
      return interaction.reply({
        content: "**Bu bir NSFW kanalı değil!**",
        ephemeral: true,
      });
    }

    const query = interaction.options.getString("etiket").trim().slice(0, 50);
    await interaction.deferReply();

    try {
      const gifs = await searchGifs(query);
      if (!gifs.length) {
        return interaction.editReply(`\`${query}\` için sonuç bulunamadı.`);
      }
      const picked = gifs[Math.floor(Math.random() * gifs.length)];
      const watchUrl = `https://www.redgifs.com/watch/${picked.id}`;
      return interaction.editReply(watchUrl);
    } catch (err) {
      console.error("[redgifs]", err?.response?.data || err.message);
      return interaction.editReply("RedGifs şu an yanıt veremedi, biraz sonra tekrar dene.");
    }
  },
};
