const db = require("../database/kv");

const STATS_COOLDOWN_MS = 15000;
const statsLastUpdate = new Map();

function formatStatChannelName(currentName, fallbackPrefix, count) {
  const cur = String(currentName || "").trim();
  if (/\d+\s*$/.test(cur)) {
    return cur.replace(/\d+(\s*)$/, `${count}$1`);
  }
  if (/^[^\p{L}\p{N}\s]/u.test(cur)) {
    return `${cur}: ${count}`;
  }
  return `${fallbackPrefix} ${count}`;
}

function updateGuildStatsChannels(guild, { force = false } = {}) {
  if (!guild) return;
  const guildId = guild.id;
  if (db.get(`statsdurum_${guildId}`) !== "açık") return;

  const now = Date.now();
  if (!force && now - (statsLastUpdate.get(guildId) || 0) < STATS_COOLDOWN_MS) return;
  statsLastUpdate.set(guildId, now);

  const toplamId = db.get(`statkanal1_${guildId}`);
  const uyeId = db.get(`statkanal2_${guildId}`);
  const botId = db.get(`statkanal3_${guildId}`);

  const totalCount = guild.memberCount ?? guild.members.cache.size;
  const botCount = guild.members.cache.filter((m) => m.user?.bot).size;
  const humanCount = Math.max(0, totalCount - botCount);

  const pairs = [
    [toplamId, "💜 Toplam", totalCount],
    [uyeId, "💜 Üye", humanCount],
    [botId, "🤖 Bot -", botCount],
  ];

  for (const [chId, fallback, count] of pairs) {
    if (!chId) continue;
    const ch = guild.channels?.cache?.get(chId);
    if (!ch || typeof ch.setName !== "function") continue;
    const nextName = formatStatChannelName(ch.name, fallback, count);
    if (ch.name !== nextName) {
      ch.setName(nextName).catch(() => {});
    }
  }
}

module.exports = {
  formatStatChannelName,
  updateGuildStatsChannels,
};
