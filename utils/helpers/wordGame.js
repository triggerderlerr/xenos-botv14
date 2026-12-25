const axios = require("axios");
const db = require("../database/kv");
const economy = require("./economy");

const STARTER_WORDS = [
  "elma", "kalem", "masa", "deniz", "orman", "kitap", "bulut", "ekmek",
  "bahar", "sokak", "sehir", "meyve", "kalp", "rüzgar", "toprak", "yıldız",
  "balık", "çicek", "güneş", "kahve", "harita", "kamera", "defter", "pencere",
  "araba", "uçak", "liman", "köprü", "nehir", "kışla", "sabah", "akşam",
  "zaman", "sözlük", "örnek", "durak", "pazar", "oyun", "müzik", "resim",
  "duvar", "tavan", "tabak", "çatal", "bıçak", "çanta", "gözlük", "saat",
  "telefon", "bilgi", "hayat", "sevgi", "umut", "yolcu", "kardeş", "arkadaş",
].map((w) => w.replace("sehir", "şehir").replace("çicek", "çiçek"));

const WORD_REGEX = /^[a-zçğıöşü]{2,24}$/;
const VOWEL_REGEX = /[aeıioöuü]/;
const CONSONANT_RUN_REGEX = /[bcçdfgğhjklmnprsştvyz]{4,}/;
const TRIPLE_CHAR_REGEX = /(.)\1\1/;

const tdkCache = new Map();
const MAX_CACHE = 5000;
const MAX_USED_WORDS = 400;

function normalizeWord(input) {
  return String(input || "").trim().toLocaleLowerCase("tr-TR");
}

function getNextLetter(word) {
  const norm = normalizeWord(word);
  if (!norm) return "";
  const last = norm.slice(-1);
  return last === "ğ" ? "g" : last;
}

function pickStarterWord() {
  return normalizeWord(STARTER_WORDS[Math.floor(Math.random() * STARTER_WORDS.length)]);
}

function getConfig(guildId) {
  const cfg = db.get(`wordGame_${guildId}`);
  return cfg && typeof cfg === "object" ? cfg : null;
}

function saveConfig(guildId, cfg) {
  db.set(`wordGame_${guildId}`, cfg);
}

function isPhoneticTurkishWord(word) {
  if (!WORD_REGEX.test(word)) return false;
  if (!VOWEL_REGEX.test(word)) return false;
  if (CONSONANT_RUN_REGEX.test(word)) return false;
  if (TRIPLE_CHAR_REGEX.test(word)) return false;
  return true;
}

async function checkTdkWord(word) {
  if (tdkCache.has(word)) return tdkCache.get(word);

  let valid;
  try {
    const res = await axios.get(`https://sozluk.gov.tr/gts?ara=${encodeURIComponent(word)}`, {
      timeout: 2500,
      headers: { "User-Agent": "XenosBot/1.0" },
    });
    if (Array.isArray(res.data) && res.data.length > 0 && !res.data[0]?.error) {
      valid = true;
    } else if (res.data && res.data.error) {
      valid = false;
    } else {
      valid = isPhoneticTurkishWord(word);
    }
  } catch {
    valid = isPhoneticTurkishWord(word);
  }

  if (tdkCache.size >= MAX_CACHE) {
    const firstKey = tdkCache.keys().next().value;
    tdkCache.delete(firstKey);
  }
  tdkCache.set(word, valid);
  return valid;
}

function validateMoveSync(cfg, userId, rawWord) {
  const word = normalizeWord(rawWord);
  if (!WORD_REGEX.test(word)) {
    return { ok: false, word, reason: "Tek bir Türkçe kelime yazmalısın." };
  }
  if (cfg.lastUserId && cfg.lastUserId === userId) {
    return { ok: false, word, reason: "Üst üste iki kelime yazamazsın, başkasını bekle." };
  }
  if (cfg.lastLetter && !word.startsWith(cfg.lastLetter)) {
    return { ok: false, word, reason: `Kelime **${cfg.lastLetter.toLocaleUpperCase("tr-TR")}** harfi ile başlamalı.` };
  }
  if (Array.isArray(cfg.usedWords) && cfg.usedWords.includes(word)) {
    return { ok: false, word, reason: `**${word}** bu turda zaten kullanıldı.` };
  }
  return { ok: true, word };
}

function sendTempNotice(channel, text) {
  channel
    .send(text)
    .then((sent) => setTimeout(() => sent.delete().catch(() => {}), 4000))
    .catch(() => {});
}

async function handleWordGameMessage(message) {
  if (!message.guild || message.author.bot) return false;
  const cfg = getConfig(message.guild.id);
  if (!cfg?.enabled || cfg.channelId !== message.channel.id) return false;

  const content = String(message.content || "").trim();
  if (!content || content.startsWith(">") || content.startsWith("!")) {
    return true;
  }

  const syncCheck = validateMoveSync(cfg, message.author.id, content);
  if (!syncCheck.ok) {
    await message.delete().catch(() => {});
    sendTempNotice(message.channel, `<@${message.author.id}> ${syncCheck.reason}`);
    return true;
  }

  const validDict = await checkTdkWord(syncCheck.word);
  if (!validDict) {
    await message.delete().catch(() => {});
    sendTempNotice(message.channel, `<@${message.author.id}> **${syncCheck.word}** sözlükte bulunamadı.`);
    return true;
  }

  // Re-read in case another valid word arrived during the HTTP lookup
  const latest = getConfig(message.guild.id);
  if (!latest?.enabled || latest.channelId !== message.channel.id) return true;
  const recheck = validateMoveSync(latest, message.author.id, syncCheck.word);
  if (!recheck.ok) {
    await message.delete().catch(() => {});
    sendTempNotice(message.channel, `<@${message.author.id}> ${recheck.reason}`);
    return true;
  }

  const rawLast = syncCheck.word.slice(-1);
  const nextLetter = getNextLetter(syncCheck.word);
  const used = Array.isArray(latest.usedWords) ? latest.usedWords : [];
  used.push(syncCheck.word);
  if (used.length >= MAX_USED_WORDS) {
    latest.usedWords = used.slice(used.length - 200);
  } else {
    latest.usedWords = used;
  }

  latest.currentWord = syncCheck.word;
  latest.lastLetter = nextLetter;
  latest.lastUserId = message.author.id;
  latest.chain = (latest.chain || 0) + 1;
  latest.scores = latest.scores && typeof latest.scores === "object" ? latest.scores : {};
  latest.scores[message.author.id] = (latest.scores[message.author.id] || 0) + 1;
  saveConfig(message.guild.id, latest);

  const reward = 5 + Math.min(15, syncCheck.word.length);
  economy.addCoins(message.guild.id, message.author.id, reward);

  await message.react("✅").catch(() => {});

  if (rawLast === "ğ") {
    message.channel.send("Kelime ğ ile bittiği için sıradaki harf **g** olarak devam ediyor.").catch(() => {});
  } else if (latest.chain % 25 === 0) {
    message.channel.send(`Zincir ${latest.chain} kelimeye ulaştı. Sıradaki harf: **${nextLetter.toLocaleUpperCase("tr-TR")}**.`).catch(() => {});
  }

  return true;
}

module.exports = {
  normalizeWord,
  getNextLetter,
  pickStarterWord,
  isPhoneticTurkishWord,
  validateMoveSync,
  getConfig,
  saveConfig,
  handleWordGameMessage,
};
