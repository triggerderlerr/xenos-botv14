const axios = require("axios");

const API_BASE = "https://api.redgifs.com/v2";
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

const CATEGORY_CHOICES = [
  { name: "Amateur", value: "Amateur" },
  { name: "Anal", value: "Anal" },
  { name: "Asian", value: "Asian" },
  { name: "Ass", value: "Ass" },
  { name: "BBW", value: "BBW" },
  { name: "Big Ass", value: "Big Ass" },
  { name: "Big Tits", value: "Big Tits" },
  { name: "Blonde", value: "Blonde" },
  { name: "Blowjob", value: "Blowjob" },
  { name: "Boobs", value: "Boobs" },
  { name: "Brunette", value: "Brunette" },
  { name: "Cosplay", value: "Cosplay" },
  { name: "Cumshot", value: "Cumshot" },
  { name: "Ebony", value: "Ebony" },
  { name: "Feet", value: "Feet" },
  { name: "Hardcore", value: "Hardcore" },
  { name: "Latina", value: "Latina" },
  { name: "Lesbian", value: "Lesbian" },
  { name: "Lingerie", value: "Lingerie" },
  { name: "MILF", value: "MILF" },
  { name: "PAWG", value: "PAWG" },
  { name: "Petite", value: "Petite" },
  { name: "POV", value: "POV" },
  { name: "Pussy", value: "Pussy" },
  { name: "Redhead", value: "Redhead" },
];

const OPTIONS = [
  {
    name: "kategori",
    description: "Kategori seç",
    type: 3,
    required: false,
    choices: CATEGORY_CHOICES,
  },
  {
    name: "arama",
    description: "Listede olmayan özel etiket yaz",
    type: 3,
    required: false,
  },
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

async function searchMedia({ category, customQuery, mediaType }) {
  const params = { count: 40, order: "trending", type: mediaType };
  if (customQuery) {
    params.search_text = customQuery;
  } else if (category) {
    params.tags = category;
  }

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
      const items = Array.isArray(data?.gifs) ? data.gifs : [];
      if (category && !customQuery) {
        const wanted = category.toLowerCase();
        const exact = items.filter(
          (item) =>
            Array.isArray(item?.tags) &&
            item.tags.some((t) => String(t).toLowerCase() === wanted)
        );
        if (exact.length) return exact;
      }
      return items;
    } catch (err) {
      if (attempt === 0 && err?.response?.status === 401) continue;
      throw err;
    }
  }
  return [];
}

module.exports = { CATEGORY_CHOICES, OPTIONS, searchMedia };
