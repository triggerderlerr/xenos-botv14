const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const ms = require("ms");
const db = require("../database/kv");

const CASE_POINTS = {
  uyari: 5,
  zamanasimi: 10,
  kick: 15,
  jail: 20,
  ban: 30,
};

const TYPE_LABELS = {
  uyari: "Uyarı",
  zamanasimi: "Zamanaşımı",
  kick: "Atılma (Kick)",
  jail: "Karantina (Jail)",
  ban: "Yasaklama (Ban)",
};

const MAX_RECORDS = 100;
let jailTimer = null;

function parseTurkishDuration(input) {
  if (!input || typeof input !== "string") return null;
  const normalized = input
    .trim()
    .replace(/saniye|sn|sc/gi, "s")
    .replace(/dakika|dk/gi, "m")
    .replace(/saat|sa/gi, "h")
    .replace(/gün|gun|gü|g/gi, "d")
    .replace(/hafta|hf/gi, "w");
  const parsed = ms(normalized);
  if (!parsed || !Number.isFinite(parsed) || parsed < 1000) return null;
  return parsed;
}

function getSicil(guildId, userId) {
  const list = db.get(`sicil_${guildId}_${userId}`);
  return Array.isArray(list) ? list : [];
}

function saveSicil(guildId, userId, list) {
  db.set(`sicil_${guildId}_${userId}`, list.slice(-MAX_RECORDS));
}

function nextCaseId(guildId) {
  const seq = Number(db.get(`sicilSeq_${guildId}`)) || 0;
  const next = seq + 1;
  db.set(`sicilSeq_${guildId}`, next);
  return next;
}

function addSicilRecord(guildId, userId, { type, reason, moderatorId, durationMs = null, active = true }) {
  const list = getSicil(guildId, userId);
  const record = {
    id: nextCaseId(guildId),
    type,
    reason: String(reason || "Sebep belirtilmedi").slice(0, 300),
    moderatorId: moderatorId || null,
    timestamp: Date.now(),
    durationMs: durationMs || null,
    active: Boolean(active),
    points: CASE_POINTS[type] ?? 0,
  };
  list.push(record);
  saveSicil(guildId, userId, list);
  return record;
}

function removeSicilWarning(guildId, userId, caseId) {
  const list = getSicil(guildId, userId);
  const target = list.find((r) => r.id === caseId && r.type === "uyari" && r.active);
  if (!target) return null;
  target.active = false;
  saveSicil(guildId, userId, list);
  return target;
}

function clearActiveWarnings(guildId, userId) {
  const list = getSicil(guildId, userId);
  let count = 0;
  for (const r of list) {
    if (r.type === "uyari" && r.active) {
      r.active = false;
      count++;
    }
  }
  if (count > 0) saveSicil(guildId, userId, list);
  return count;
}

function clearAllSicil(guildId, userId) {
  const list = getSicil(guildId, userId);
  db.delete(`sicil_${guildId}_${userId}`);
  return list.length;
}

function getSicilSummary(guildId, userId) {
  const list = getSicil(guildId, userId);
  let totalPoints = 0;
  let activeWarnings = 0;
  for (const r of list) {
    if (r.type === "uyari" && !r.active) continue;
    totalPoints += Number(r.points) || 0;
    if (r.type === "uyari" && r.active) activeWarnings += 1;
  }
  return { records: list, totalPoints, activeWarnings };
}

function getWarnConfig(guildId) {
  const cfg = db.get(`warnCfg_${guildId}`);
  if (cfg && typeof cfg === "object") {
    return {
      timeoutAt: Number.isFinite(cfg.timeoutAt) ? cfg.timeoutAt : 3,
      timeoutMs: Number.isFinite(cfg.timeoutMs) ? cfg.timeoutMs : 60 * 60 * 1000,
      jailAt: Number.isFinite(cfg.jailAt) ? cfg.jailAt : 5,
    };
  }
  return { timeoutAt: 3, timeoutMs: 60 * 60 * 1000, jailAt: 5 };
}

function saveWarnConfig(guildId, cfg) {
  db.set(`warnCfg_${guildId}`, cfg);
}

function getJailConfig(guildId) {
  const cfg = db.get(`jailCfg_${guildId}`);
  return cfg && typeof cfg === "object" ? cfg : { roleId: null, logChannelId: null };
}

function saveJailConfig(guildId, cfg) {
  db.set(`jailCfg_${guildId}`, cfg);
}

function getActiveJails(guildId) {
  const data = db.get(`activeJails_${guildId}`);
  return data && typeof data === "object" && !Array.isArray(data) ? data : {};
}

function saveActiveJails(guildId, data) {
  if (!data || Object.keys(data).length === 0) {
    db.delete(`activeJails_${guildId}`);
    return;
  }
  db.set(`activeJails_${guildId}`, data);
}

function sendJailLog(guild, title, description, color = "#2B2D31") {
  const jailCfg = getJailConfig(guild.id);
  const channelId = jailCfg.logChannelId || db.get(`logchannels_${guild.id}`);
  if (!channelId) return;
  const ch = guild.channels.cache.get(channelId);
  if (!ch?.send) return;
  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(title)
    .setDescription(description)
    .setTimestamp();
  ch.send({ embeds: [embed] }).catch(() => {});
}

async function jailMember(guild, targetMember, moderatorId, reason, durationMs = null) {
  const cfg = getJailConfig(guild.id);
  if (!cfg.roleId) {
    return { ok: false, error: "Karantina rolü ayarlanmamış. Önce `/jail ayar` komutunu kullan." };
  }
  const jailRole = guild.roles.cache.get(cfg.roleId);
  if (!jailRole) {
    return { ok: false, error: "Ayarlı karantina rolü bulunamadı (silinmiş olabilir)." };
  }
  if (!jailRole.editable) {
    return { ok: false, error: "Karantina rolü benim yetki sıramın üstünde." };
  }
  if (!targetMember) {
    return { ok: false, error: "Kullanıcı sunucuda bulunamadı." };
  }

  const botMember = guild.members.me;
  if (botMember && targetMember.roles.highest.position >= botMember.roles.highest.position) {
    return { ok: false, error: "Bu üyenin rolü benim yetki sıramdan yüksek veya eşit." };
  }

  const savedRoles = [];
  const keepRoles = [jailRole.id];

  for (const role of targetMember.roles.cache.values()) {
    if (role.id === guild.id || role.id === jailRole.id) continue;
    if (role.managed) {
      keepRoles.push(role.id);
    } else if (role.editable) {
      savedRoles.push(role.id);
    } else {
      keepRoles.push(role.id);
    }
  }

  const activeJails = getActiveJails(guild.id);
  const previousEntry = activeJails[targetMember.id];
  const mergedSavedRoles = previousEntry?.roles?.length ? previousEntry.roles : savedRoles;

  try {
    await targetMember.roles.set(keepRoles, reason || "Karantina");
  } catch (err) {
    return { ok: false, error: `Roller güncellenemedi: ${err.message}` };
  }

  const now = Date.now();
  const expiresAt = durationMs ? now + durationMs : null;
  activeJails[targetMember.id] = {
    roles: mergedSavedRoles,
    expiresAt,
    reason: String(reason || "Sebep belirtilmedi").slice(0, 300),
    moderatorId: moderatorId || null,
    jailedAt: now,
  };
  saveActiveJails(guild.id, activeJails);

  const record = addSicilRecord(guild.id, targetMember.id, {
    type: "jail",
    reason,
    moderatorId,
    durationMs,
  });

  const modText = moderatorId ? `<@${moderatorId}>` : "Otomatik";
  const endText = expiresAt ? `<t:${Math.floor(expiresAt / 1000)}:R>` : "Süresiz";
  sendJailLog(
    guild,
    "Karantina Uygulandı",
    `Üye: <@${targetMember.id}>\nYetkili: ${modText}\nBitiş: ${endText}\nSebep: ${record.reason}\nKayıt: #${record.id}`,
    "#DC2626"
  );

  return { ok: true, record, expiresAt, savedCount: mergedSavedRoles.length };
}

async function unjailMember(guild, userId, moderatorId, reason = "Karantina süresi doldu") {
  const activeJails = getActiveJails(guild.id);
  const entry = activeJails[userId];
  if (!entry) {
    return { ok: false, error: "Bu kullanıcı karantinada değil." };
  }

  delete activeJails[userId];
  saveActiveJails(guild.id, activeJails);

  const cfg = getJailConfig(guild.id);
  const member = await guild.members.fetch(userId).catch(() => null);
  let restoredCount = 0;

  if (member) {
    const validRestoreIds = (entry.roles || []).filter((id) => {
      const r = guild.roles.cache.get(id);
      return r && !r.managed && r.editable && id !== guild.id && id !== cfg.roleId;
    });
    const managedIds = [...member.roles.cache.values()]
      .filter((r) => r.managed || (r.id !== guild.id && r.id !== cfg.roleId && !r.editable))
      .map((r) => r.id);

    const nextRoles = [...new Set([...managedIds, ...validRestoreIds])];
    await member.roles.set(nextRoles, reason).catch(() => {});
    restoredCount = validRestoreIds.length;
  }

  const modText = moderatorId ? `<@${moderatorId}>` : "Otomatik";
  sendJailLog(
    guild,
    "Karantina Kaldırıldı",
    `Üye: <@${userId}>\nYetkili: ${modText}\nSebep: ${reason}\nGeri verilen rol: ${restoredCount}`,
    "#10B981"
  );

  return { ok: true, restoredCount, memberFound: Boolean(member) };
}

async function reapplyJailIfActive(member) {
  const guild = member?.guild;
  if (!guild) return false;
  const activeJails = getActiveJails(guild.id);
  const entry = activeJails[member.id];
  if (!entry) return false;

  if (entry.expiresAt && Date.now() >= entry.expiresAt) {
    delete activeJails[member.id];
    saveActiveJails(guild.id, activeJails);
    return false;
  }

  const cfg = getJailConfig(guild.id);
  const jailRole = cfg.roleId ? guild.roles.cache.get(cfg.roleId) : null;
  if (jailRole?.editable) {
    await member.roles.add(jailRole, "Aktif karantina yeniden uygulandı").catch(() => {});
  }
  return true;
}

function startJailScheduler(client) {
  if (jailTimer) clearInterval(jailTimer);
  const checkExpired = async () => {
    const now = Date.now();
    for (const entry of db.all()) {
      if (!entry.id.startsWith("activeJails_")) continue;
      const guildId = entry.id.slice("activeJails_".length);
      const map = entry.data;
      if (!map || typeof map !== "object") continue;

      const guild = client.guilds.cache.get(guildId);
      if (!guild) continue;

      for (const [userId, jail] of Object.entries(map)) {
        if (jail?.expiresAt && now >= jail.expiresAt) {
          await unjailMember(guild, userId, null, "Karantina süresi doldu").catch(() => {});
        }
      }
    }
  };

  checkExpired().catch(() => {});
  jailTimer = setInterval(() => {
    checkExpired().catch(() => {});
  }, 30000);
  if (typeof jailTimer.unref === "function") jailTimer.unref();
}

module.exports = {
  CASE_POINTS,
  TYPE_LABELS,
  parseTurkishDuration,
  getSicil,
  addSicilRecord,
  removeSicilWarning,
  clearActiveWarnings,
  clearAllSicil,
  getSicilSummary,
  getWarnConfig,
  saveWarnConfig,
  getJailConfig,
  saveJailConfig,
  getActiveJails,
  jailMember,
  unjailMember,
  reapplyJailIfActive,
  startJailScheduler,
};
