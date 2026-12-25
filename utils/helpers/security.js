const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const db = require("../database/kv");
const config = require("../constants/config.json");
const punishSystem = require("./punishSystem");

const ONE_HOUR_MS = 60 * 60 * 1000;
const RAID_ALERT_COOLDOWN_MS = 15 * 1000;

const DANGEROUS_MOD_PERMS = [
  PermissionsBitField.Flags.Administrator,
  PermissionsBitField.Flags.ManageGuild,
  PermissionsBitField.Flags.ManageChannels,
  PermissionsBitField.Flags.ManageRoles,
  PermissionsBitField.Flags.BanMembers,
  PermissionsBitField.Flags.KickMembers,
];

const executorActions = new Map();
const joinWindows = new Map();
const raidActiveUntil = new Map();
const lastRaidAlert = new Map();

function getWhitelist(guildId) {
  const data = db.get(`guardWhitelist_${guildId}`);
  if (data && typeof data === "object") {
    return {
      users: Array.isArray(data.users) ? data.users : [],
      roles: Array.isArray(data.roles) ? data.roles : [],
      hourlyLimit: Number.isFinite(data.hourlyLimit) ? Math.max(0, Math.floor(data.hourlyLimit)) : 0,
    };
  }
  return { users: [], roles: [], hourlyLimit: 0 };
}

function saveWhitelist(guildId, wl) {
  db.set(`guardWhitelist_${guildId}`, {
    users: [...new Set(wl.users || [])],
    roles: [...new Set(wl.roles || [])],
    hourlyLimit: Math.max(0, Math.floor(wl.hourlyLimit || 0)),
  });
}

function sendSecurityLog(guild, preferredChannelId, title, description) {
  const chId = preferredChannelId || db.get(`logchannels_${guild.id}`);
  if (!chId) return;
  const ch = guild.channels.cache.get(chId);
  if (!ch?.send) return;
  const embed = new EmbedBuilder()
    .setColor("#DC2626")
    .setTitle(title)
    .setDescription(description)
    .setTimestamp();
  ch.send({ embeds: [embed] }).catch(() => {});
}

async function checkGuardPermission(client, guild, executorId) {
  if (!guild || !executorId) return false;
  const botOwnerId = process.env.OWNER_ID || config.owner;
  if (
    executorId === client?.user?.id ||
    executorId === guild.ownerId ||
    executorId === botOwnerId
  ) {
    return true;
  }

  const wl = getWhitelist(guild.id);
  let allowed = wl.users.includes(executorId);
  let member = guild.members.cache.get(executorId) || null;

  if (!allowed && wl.roles.length > 0) {
    if (!member) member = await guild.members.fetch(executorId).catch(() => null);
    if (member && wl.roles.some((rid) => member.roles.cache.has(rid))) {
      allowed = true;
    }
  }

  if (!allowed) return false;

  if (wl.hourlyLimit > 0) {
    const now = Date.now();
    const key = `${guild.id}_${executorId}`;
    const recent = (executorActions.get(key) || []).filter((ts) => now - ts < ONE_HOUR_MS);
    recent.push(now);
    executorActions.set(key, recent);

    if (recent.length > wl.hourlyLimit) {
      // Remove from user whitelist and drop removable dangerous roles
      wl.users = wl.users.filter((id) => id !== executorId);
      saveWhitelist(guild.id, wl);
      executorActions.delete(key);

      if (!member) member = await guild.members.fetch(executorId).catch(() => null);
      let strippedCount = 0;
      if (member) {
        const toStrip = member.roles.cache.filter(
          (r) =>
            !r.managed &&
            r.editable &&
            r.id !== guild.id &&
            DANGEROUS_MOD_PERMS.some((perm) => r.permissions.has(perm))
        );
        if (toStrip.size > 0) {
          await member.roles.remove([...toStrip.keys()], "Koruma işlem limiti aşıldı").catch(() => {});
          strippedCount = toStrip.size;
        }
      }

      sendSecurityLog(
        guild,
        null,
        "Koruma Limiti Aşıldı",
        `Üye: <@${executorId}>\nLimit: saatte ${wl.hourlyLimit} işlem\nAlınan yetki rolü: ${strippedCount}\nÜye güvenli listeden çıkarıldı.`
      );
      return false;
    }
  }

  return true;
}

function getAntiRaidConfig(guildId) {
  const cfg = db.get(`antiRaid_${guildId}`);
  if (cfg && typeof cfg === "object") {
    return {
      enabled: Boolean(cfg.enabled),
      threshold: Math.max(2, Math.floor(cfg.threshold || 5)),
      windowSec: Math.max(3, Math.floor(cfg.windowSec || 10)),
      action: ["kick", "ban", "jail"].includes(cfg.action) ? cfg.action : "kick",
      minAccountDays: Math.max(0, Math.floor(cfg.minAccountDays || 0)),
      logChannelId: cfg.logChannelId || null,
    };
  }
  return {
    enabled: false,
    threshold: 5,
    windowSec: 10,
    action: "kick",
    minAccountDays: 0,
    logChannelId: null,
  };
}

function saveAntiRaidConfig(guildId, cfg) {
  db.set(`antiRaid_${guildId}`, cfg);
}

function evaluateAntiRaidJoin(guildId, userId, accountAgeMs, now = Date.now()) {
  const cfg = getAntiRaidConfig(guildId);
  if (!cfg.enabled) return { trigger: false, reason: null, action: cfg.action, cfg };

  if (cfg.minAccountDays > 0 && accountAgeMs < cfg.minAccountDays * 24 * 60 * 60 * 1000) {
    return {
      trigger: true,
      reason: `Hesap yaşı ${cfg.minAccountDays} günden yeni`,
      action: cfg.action,
      cfg,
    };
  }

  const windowMs = cfg.windowSec * 1000;
  const list = (joinWindows.get(guildId) || []).filter((ts) => now - ts < windowMs);
  list.push(now);
  joinWindows.set(guildId, list);

  const activeUntil = raidActiveUntil.get(guildId) || 0;
  if (list.length >= cfg.threshold) {
    raidActiveUntil.set(guildId, now + Math.max(30000, windowMs * 3));
    return {
      trigger: true,
      reason: `Anti-raid (${cfg.windowSec} saniyede ${list.length} giriş)`,
      action: cfg.action,
      cfg,
    };
  }

  if (now < activeUntil) {
    return {
      trigger: true,
      reason: "Anti-raid koruma modu aktif",
      action: cfg.action,
      cfg,
    };
  }

  return { trigger: false, reason: null, action: cfg.action, cfg };
}

async function handleAntiRaidOnJoin(client, member) {
  if (!member?.guild || !member.user || member.user.bot) return false;
  const guild = member.guild;
  const ageMs = Date.now() - (member.user.createdTimestamp || Date.now());
  const verdict = evaluateAntiRaidJoin(guild.id, member.id, ageMs);
  if (!verdict.trigger) return false;

  let applied = verdict.action;
  if (applied === "jail") {
    const jailRes = await punishSystem.jailMember(guild, member, client.user?.id, verdict.reason, null);
    if (!jailRes.ok) {
      applied = "kick";
      await member.kick(verdict.reason).catch(() => {});
    }
  } else if (applied === "ban") {
    await member.ban({ reason: verdict.reason }).catch(() => {});
  } else {
    await member.kick(verdict.reason).catch(() => {});
  }

  const now = Date.now();
  if (now - (lastRaidAlert.get(guild.id) || 0) >= RAID_ALERT_COOLDOWN_MS) {
    lastRaidAlert.set(guild.id, now);
    sendSecurityLog(
      guild,
      verdict.cfg.logChannelId,
      "Anti-Raid Tetiklendi",
      `Son işlem: ${applied}\nSebep: ${verdict.reason}\nÜye: <@${member.id}> (${member.user.username})`
    );
  }

  return true;
}

module.exports = {
  getWhitelist,
  saveWhitelist,
  checkGuardPermission,
  getAntiRaidConfig,
  saveAntiRaidConfig,
  evaluateAntiRaidJoin,
  handleAntiRaidOnJoin,
  _internal: {
    executorActions,
    joinWindows,
    raidActiveUntil,
  },
};
