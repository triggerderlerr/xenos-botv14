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

async function searchMedia(query, mediaType) {
  const params = { count: 25, order: "trending", type: mediaType };
  if (query) params.search_text = query;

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

module.exports = { CATEGORY_CHOICES, OPTIONS, searchMedia };
