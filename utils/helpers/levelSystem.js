const { createCanvas, loadImage } = require("canvas");
const axios = require("axios");
const db = require("../database/kv");
const economy = require("./economy");

const FONT_STACK = '"DejaVu Sans", "Liberation Sans", "Noto Sans", "Arial", sans-serif';
const XP_COOLDOWN_MS = 45 * 1000;
const VOICE_XP_PER_MIN = 10;
const VOICE_COINS_PER_MIN = 3;
const MSG_COINS = 3;

const xpCooldowns = new Map();
const voiceSessions = new Map();

function neededXp(level) {
  const lvl = Math.max(0, Math.floor(level || 0));
  return 5 * lvl * lvl + 50 * lvl + 100;
}

function statsKey(guildId, userId) {
  return `userStats_${guildId}_${userId}`;
}

function getLevelConfig(guildId) {
  const cfg = db.get(`levelCfg_${guildId}`);
  return cfg && typeof cfg === "object" ? cfg : { mode: "off", logChannelId: null };
}

function saveLevelConfig(guildId, cfg) {
  db.set(`levelCfg_${guildId}`, cfg);
}

function getLevelRoles(guildId) {
  const arr = db.get(`levelRoles_${guildId}`);
  return Array.isArray(arr) ? arr.sort((a, b) => a.level - b.level) : [];
}

function saveLevelRoles(guildId, roles) {
  db.set(`levelRoles_${guildId}`, [...roles].sort((a, b) => a.level - b.level));
}

function getRawStats(guildId, userId) {
  const data = db.get(statsKey(guildId, userId));
  if (!data || typeof data !== "object") {
    return { xp: 0, totalXp: 0, level: 0, messages: 0, voiceMs: 0 };
  }
  return {
    xp: Math.max(0, Math.floor(data.xp || 0)),
    totalXp: Math.max(0, Math.floor(data.totalXp || 0)),
    level: Math.max(0, Math.floor(data.level || 0)),
    messages: Math.max(0, Math.floor(data.messages || 0)),
    voiceMs: Math.max(0, Math.floor(data.voiceMs || 0)),
  };
}

function saveStats(guildId, userId, stats) {
  db.set(statsKey(guildId, userId), stats);
}

function getUserFullStats(guildId, userId) {
  const stats = getRawStats(guildId, userId);
  const sKey = `${guildId}_${userId}`;
  const startedAt = voiceSessions.get(sKey);
  if (startedAt) {
    stats.voiceMs += Math.max(0, Date.now() - startedAt);
  }
  return stats;
}

function getGuildRanking(guildId, sortBy = "level") {
  const prefix = `userStats_${guildId}_`;
  const rows = [];
  const seen = new Set();

  for (const entry of db.all()) {
    if (!entry.id.startsWith(prefix)) continue;
    const userId = entry.id.slice(prefix.length);
    seen.add(userId);
    const s = getUserFullStats(guildId, userId);
    rows.push({
      userId,
      ...s,
      coins: economy.getBalance(guildId, userId),
    });
  }

  // Include active voice users with no persisted stats yet
  for (const key of voiceSessions.keys()) {
    if (!key.startsWith(`${guildId}_`)) continue;
    const userId = key.slice(guildId.length + 1);
    if (seen.has(userId)) continue;
    const s = getUserFullStats(guildId, userId);
    rows.push({
      userId,
      ...s,
      coins: economy.getBalance(guildId, userId),
    });
  }

  // Include coin holders when sorting by coin
  if (sortBy === "coin") {
    const coinPrefix = `coins_${guildId}_`;
    for (const entry of db.all()) {
      if (!entry.id.startsWith(coinPrefix)) continue;
      const userId = entry.id.slice(coinPrefix.length);
      if (seen.has(userId)) continue;
      seen.add(userId);
      const s = getUserFullStats(guildId, userId);
      rows.push({
        userId,
        ...s,
        coins: economy.getBalance(guildId, userId),
      });
    }
  }

  if (sortBy === "messages") {
    rows.sort((a, b) => b.messages - a.messages || b.totalXp - a.totalXp);
  } else if (sortBy === "voice") {
    rows.sort((a, b) => b.voiceMs - a.voiceMs || b.totalXp - a.totalXp);
  } else if (sortBy === "coin") {
    rows.sort((a, b) => b.coins - a.coins || b.totalXp - a.totalXp);
  } else {
    rows.sort((a, b) => b.totalXp - a.totalXp || b.messages - a.messages);
  }

  return rows;
}

function formatDurationTr(ms) {
  const totalMin = Math.floor(Math.max(0, ms) / 60000);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours > 0) return `${hours} sa ${mins} dk`;
  return `${mins} dk`;
}

async function grantLevelRewards(guild, member, newLevel) {
  if (!guild || !member) return;
  const roles = getLevelRoles(guild.id);
  for (const r of roles) {
    if (r.level > newLevel) continue;
    if (member.roles.cache.has(r.roleId)) continue;
    const role = guild.roles.cache.get(r.roleId);
    if (role?.editable) {
      await member.roles.add(role).catch(() => {});
    }
  }
}

async function sendLevelUpNotice(guild, member, fallbackChannel, newLevel) {
  const cfg = getLevelConfig(guild.id);
  if (cfg.mode === "off") return;

  let target = null;
  if (cfg.mode === "channel" && cfg.logChannelId) {
    target = guild.channels.cache.get(cfg.logChannelId) || null;
  } else if (cfg.mode === "current") {
    target = fallbackChannel || null;
  }
  if (!target?.send) return;

  await target
    .send(`<@${member.id}> seviye ${newLevel} oldu.`)
    .catch(() => {});
}

async function addXpToUser(guild, member, userId, amount, fallbackChannel = null) {
  const guildId = guild.id;
  const gain = Math.max(0, Math.floor(Number(amount) || 0));
  const stats = getRawStats(guildId, userId);
  if (gain === 0) return { stats, leveledUp: false };

  const oldLevel = stats.level;
  stats.xp += gain;
  stats.totalXp += gain;

  while (stats.xp >= neededXp(stats.level)) {
    stats.xp -= neededXp(stats.level);
    stats.level += 1;
  }

  saveStats(guildId, userId, stats);

  const leveledUp = stats.level > oldLevel;
  if (leveledUp) {
    const m = member || (await guild.members.fetch(userId).catch(() => null));
    if (m) {
      await grantLevelRewards(guild, m, stats.level);
      await sendLevelUpNotice(guild, m, fallbackChannel, stats.level);
    }
  }

  return { stats, leveledUp, oldLevel };
}

async function handleMessageXp(message) {
  if (!message.guild || message.author.bot) return;
  const guildId = message.guild.id;
  const userId = message.author.id;

  const stats = getRawStats(guildId, userId);
  stats.messages += 1;
  saveStats(guildId, userId, stats);

  const cdKey = `${guildId}_${userId}`;
  const now = Date.now();
  const last = xpCooldowns.get(cdKey) || 0;
  if (now - last < XP_COOLDOWN_MS) return;

  xpCooldowns.set(cdKey, now);
  if (xpCooldowns.size > 10000) {
    for (const [k, ts] of xpCooldowns) {
      if (now - ts >= XP_COOLDOWN_MS) xpCooldowns.delete(k);
    }
  }

  const gain = 15 + Math.floor(Math.random() * 11);
  economy.addCoins(guildId, userId, MSG_COINS);
  await addXpToUser(message.guild, message.member, userId, gain, message.channel);
}

function isEligibleVoiceState(state) {
  return Boolean(
    state?.channelId &&
    state?.guild &&
    state.channelId !== state.guild.afkChannelId &&
    !state.selfDeaf &&
    !state.serverDeaf &&
    !state.member?.user?.bot
  );
}

async function flushVoiceSession(guild, member, userId) {
  const key = `${guild.id}_${userId}`;
  const startedAt = voiceSessions.get(key);
  if (!startedAt) return;
  voiceSessions.delete(key);

  const elapsed = Math.max(0, Date.now() - startedAt);
  if (elapsed < 1000) return;

  const stats = getRawStats(guild.id, userId);
  stats.voiceMs += elapsed;
  saveStats(guild.id, userId, stats);

  const fullMinutes = Math.floor(elapsed / 60000);
  if (fullMinutes > 0) {
    economy.addCoins(guild.id, userId, fullMinutes * VOICE_COINS_PER_MIN);
    await addXpToUser(guild, member, userId, fullMinutes * VOICE_XP_PER_MIN, null);
  }
}

function registerVoiceTracker(client) {
  client.once("ready", () => {
    const now = Date.now();
    for (const guild of client.guilds.cache.values()) {
      for (const state of guild.voiceStates.cache.values()) {
        if (isEligibleVoiceState(state)) {
          voiceSessions.set(`${guild.id}_${state.id}`, now);
        }
      }
    }
  });

  client.on("voiceStateUpdate", async (oldState, newState) => {
    const guild = newState.guild || oldState.guild;
    const userId = newState.id || oldState.id;
    const member = newState.member || oldState.member;
    if (!guild || !userId || member?.user?.bot) return;

    const wasEligible = isEligibleVoiceState(oldState);
    const nowEligible = isEligibleVoiceState(newState);
    const key = `${guild.id}_${userId}`;

    if (wasEligible && !nowEligible) {
      await flushVoiceSession(guild, member, userId);
    } else if (!wasEligible && nowEligible) {
      voiceSessions.set(key, Date.now());
    } else if (wasEligible && nowEligible && !voiceSessions.has(key)) {
      voiceSessions.set(key, Date.now());
    }
  });
}

// ======================= CANVAS PROFILE CARD =======================

function traceRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function fitText(ctx, text, maxWidth, maxSize, minSize, weight = "bold") {
  const raw = String(text ?? "").replace(/[\r\n\t]+/g, " ").trim() || "-";
  let size = maxSize;
  while (size > minSize) {
    ctx.font = `${weight} ${size}px ${FONT_STACK}`;
    if (ctx.measureText(raw).width <= maxWidth) return { text: raw, font: ctx.font };
    size -= 1;
  }
  ctx.font = `${weight} ${minSize}px ${FONT_STACK}`;
  let out = raw;
  while (out.length > 1 && ctx.measureText(out + "...").width > maxWidth) {
    out = out.slice(0, -1).trimEnd();
  }
  return { text: out === raw ? raw : out + "...", font: ctx.font };
}

async function fetchAvatar(url) {
  if (typeof url !== "string" || !url.startsWith("https://")) return null;
  try {
    const res = await axios.get(url, {
      responseType: "arraybuffer",
      timeout: 5000,
      maxContentLength: 8 * 1024 * 1024,
      headers: { "User-Agent": "XenosBot/1.0" },
    });
    return await loadImage(Buffer.from(res.data));
  } catch {
    return null;
  }
}

async function renderProfileCard(member, stats, rankInfo = {}) {
  const W = 920;
  const H = 320;
  const user = member?.user || {};
  const displayName = user.globalName || member?.displayName || user.username || "Kullanıcı";
  const handle = `@${user.username || member?.id || "uye"}`;
  const level = stats.level || 0;
  const xp = stats.xp || 0;
  const needed = neededXp(level);
  const progress = Math.max(0, Math.min(1, needed > 0 ? xp / needed : 0));
  const rank = rankInfo.rank || 1;
  const coins = rankInfo.coins ?? 0;

  const avatarUrl =
    typeof user.displayAvatarURL === "function"
      ? user.displayAvatarURL({ extension: "png", forceStatic: true, size: 256 })
      : null;
  const avatarImg = await fetchAvatar(avatarUrl);

  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, "#0B1020");
  grad.addColorStop(0.6, "#131C31");
  grad.addColorStop(1, "#0E2538");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Inner glass card
  traceRoundedRect(ctx, 24, 24, W - 48, H - 48, 22);
  ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
  ctx.stroke();

  // Accent bar
  traceRoundedRect(ctx, 24, 64, 5, H - 128, 3);
  ctx.fillStyle = "#38BDF8";
  ctx.fill();

  // Avatar
  const cx = 148;
  const cy = 160;
  const r = 76;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(56, 189, 248, 0.4)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (avatarImg) {
    ctx.drawImage(avatarImg, cx - r, cy - r, r * 2, r * 2);
  } else {
    ctx.fillStyle = "#1E293B";
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    const initial = (displayName.trim().charAt(0) || "?").toLocaleUpperCase("tr-TR");
    ctx.fillStyle = "#38BDF8";
    ctx.font = `bold 64px ${FONT_STACK}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initial, cx, cy + 4);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = "#38BDF8";
  ctx.lineWidth = 3;
  ctx.stroke();

  const contentX = 264;
  const contentRight = 860;
  const contentW = contentRight - contentX;

  // Top-right pills: Rank and Level
  const drawRightPill = (rightX, y, label, bg, border, color) => {
    ctx.font = `bold 15px ${FONT_STACK}`;
    const w = Math.ceil(ctx.measureText(label).width) + 28;
    const x = rightX - w;
    traceRoundedRect(ctx, x, y, w, 34, 17);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x + w / 2, y + 17.5);
    return x;
  };

  const nextRight = drawRightPill(
    contentRight,
    56,
    `Seviye ${level}`,
    "rgba(56, 189, 248, 0.16)",
    "rgba(56, 189, 248, 0.45)",
    "#E0F2FE"
  );
  const rankLeft = drawRightPill(
    nextRight - 10,
    56,
    `Sıra #${rank}`,
    "rgba(30, 41, 59, 0.85)",
    "rgba(148, 163, 184, 0.28)",
    "#CBD5E1"
  );

  // Display name + username
  const nameFit = fitText(ctx, displayName, Math.max(120, rankLeft - contentX - 16), 34, 22, "bold");
  ctx.font = nameFit.font;
  ctx.fillStyle = "#F8FAFC";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(nameFit.text, contentX, 58);

  const handleFit = fitText(ctx, handle, contentW, 18, 13, "normal");
  ctx.font = handleFit.font;
  ctx.fillStyle = "#94A3B8";
  ctx.fillText(handleFit.text, contentX, 104);

  // XP Bar label
  ctx.font = `600 14px ${FONT_STACK}`;
  ctx.fillStyle = "#CBD5E1";
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  ctx.fillText("Seviye ilerlemesi", contentX, 148);

  ctx.textAlign = "right";
  ctx.fillStyle = "#38BDF8";
  ctx.fillText(`${xp} / ${needed} XP`, contentRight, 148);

  // XP progress bar track
  const barY = 158;
  const barH = 22;
  traceRoundedRect(ctx, contentX, barY, contentW, barH, 11);
  ctx.fillStyle = "rgba(30, 41, 59, 0.9)";
  ctx.fill();
  ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
  ctx.lineWidth = 1;
  ctx.stroke();

  if (progress > 0) {
    const fillW = Math.max(22, Math.round(contentW * progress));
    const fillGrad = ctx.createLinearGradient(contentX, barY, contentX + fillW, barY);
    fillGrad.addColorStop(0, "#0EA5E9");
    fillGrad.addColorStop(1, "#38BDF8");
    traceRoundedRect(ctx, contentX, barY, fillW, barH, 11);
    ctx.fillStyle = fillGrad;
    ctx.fill();
  }

  // 3 stat boxes
  const boxGap = 14;
  const boxW = Math.floor((contentW - boxGap * 2) / 3);
  const boxY = 204;
  const boxH = 66;
  const items = [
    { label: "Mesaj", value: String(stats.messages || 0) },
    { label: "Ses süresi", value: formatDurationTr(stats.voiceMs || 0) },
    { label: "Coin", value: String(coins) },
  ];

  items.forEach((item, i) => {
    const x = contentX + i * (boxW + boxGap);
    traceRoundedRect(ctx, x, boxY, boxW, boxH, 14);
    ctx.fillStyle = "rgba(30, 41, 59, 0.65)";
    ctx.fill();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = `normal 13px ${FONT_STACK}`;
    ctx.fillStyle = "#94A3B8";
    ctx.fillText(item.label, x + 16, boxY + 12);

    const valFit = fitText(ctx, item.value, boxW - 32, 22, 15, "bold");
    ctx.font = valFit.font;
    ctx.fillStyle = "#F1F5F9";
    ctx.fillText(valFit.text, x + 16, boxY + 32);
  });

  return canvas.toBuffer("image/png");
}

module.exports = {
  neededXp,
  getLevelConfig,
  saveLevelConfig,
  getLevelRoles,
  saveLevelRoles,
  getRawStats,
  saveStats,
  getUserFullStats,
  getGuildRanking,
  formatDurationTr,
  addXpToUser,
  handleMessageXp,
  isEligibleVoiceState,
  registerVoiceTracker,
  renderProfileCard,
  _internal: {
    xpCooldowns,
    voiceSessions,
  },
};
