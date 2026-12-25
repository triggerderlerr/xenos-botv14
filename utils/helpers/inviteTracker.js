const db = require("../database/kv");

const FAKE_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const inviteCache = new Map();

function cfgKey(guildId) {
  return `inviteCfg_${guildId}`;
}

function statsKey(guildId, userId) {
  return `invites_${guildId}_${userId}`;
}

function byKey(guildId, memberId) {
  return `invitedBy_${guildId}_${memberId}`;
}

function getInviteConfig(guildId) {
  const cfg = db.get(cfgKey(guildId));
  return cfg && typeof cfg === "object" ? cfg : { channelId: null };
}

function saveInviteConfig(guildId, cfg) {
  db.set(cfgKey(guildId), cfg);
}

function getInviteStats(guildId, userId) {
  const data = db.get(statsKey(guildId, userId));
  if (!data || typeof data !== "object") {
    return { regular: 0, left: 0, fake: 0, bonus: 0 };
  }
  return {
    regular: Math.max(0, Math.floor(data.regular || 0)),
    left: Math.max(0, Math.floor(data.left || 0)),
    fake: Math.max(0, Math.floor(data.fake || 0)),
    bonus: Math.floor(data.bonus || 0),
  };
}

function getTotalInvites(stats) {
  return (stats.regular || 0) - (stats.left || 0) + (stats.bonus || 0);
}

function saveInviteStats(guildId, userId, stats) {
  db.set(statsKey(guildId, userId), stats);
}

async function cacheGuildInvites(guild) {
  try {
    const invites = await guild.invites.fetch();
    const map = new Map();
    for (const inv of invites.values()) {
      map.set(inv.code, {
        uses: inv.uses || 0,
        inviterId: inv.inviter?.id || null,
      });
    }
    inviteCache.set(guild.id, map);
  } catch {
    // ManageGuild izni yoksa sessizce geç
  }
}

function registerInviteTracker(client) {
  client.once("ready", async () => {
    for (const guild of client.guilds.cache.values()) {
      await cacheGuildInvites(guild);
    }
  });

  client.on("guildCreate", async (guild) => {
    await cacheGuildInvites(guild);
  });

  client.on("inviteCreate", (invite) => {
    if (!invite.guild) return;
    let map = inviteCache.get(invite.guild.id);
    if (!map) {
      map = new Map();
      inviteCache.set(invite.guild.id, map);
    }
    map.set(invite.code, {
      uses: invite.uses || 0,
      inviterId: invite.inviter?.id || null,
    });
  });

  client.on("inviteDelete", (invite) => {
    if (!invite.guild) return;
    const map = inviteCache.get(invite.guild.id);
    if (map) map.delete(invite.code);
  });
}

async function handleMemberJoinInvite(member) {
  const guild = member?.guild;
  if (!guild || !member.user || member.user.bot) return;

  const prevMap = inviteCache.get(guild.id) || new Map();
  let usedInviterId = null;
  let newInvites = null;

  try {
    newInvites = await guild.invites.fetch();
  } catch {
    return;
  }

  const nextMap = new Map();
  for (const inv of newInvites.values()) {
    const prev = prevMap.get(inv.code);
    const uses = inv.uses || 0;
    const inviterId = inv.inviter?.id || null;
    nextMap.set(inv.code, { uses, inviterId });

    if (!usedInviterId && inviterId && ((prev && uses > prev.uses) || (!prev && uses === 1))) {
      usedInviterId = inviterId;
    }
  }
  inviteCache.set(guild.id, nextMap);

  const cfg = getInviteConfig(guild.id);
  const logCh = cfg.channelId ? guild.channels.cache.get(cfg.channelId) : null;

  if (!usedInviterId) {
    if (logCh?.send) {
      logCh.send(`<@${member.id}> sunucuya katıldı (davet eden tespit edilemedi).`).catch(() => {});
    }
    return;
  }

  const isFake = Date.now() - (member.user.createdTimestamp || 0) < FAKE_AGE_MS;
  const stats = getInviteStats(guild.id, usedInviterId);
  if (isFake) {
    stats.fake += 1;
  } else {
    stats.regular += 1;
  }
  saveInviteStats(guild.id, usedInviterId, stats);
  db.set(byKey(guild.id, member.id), { inviterId: usedInviterId, isFake });

  if (logCh?.send) {
    const total = getTotalInvites(stats);
    const note = isFake ? " (yeni hesap)" : "";
    logCh
      .send(`<@${member.id}> sunucuya <@${usedInviterId}> davetiyle katıldı${note}. Toplam: ${total}.`)
      .catch(() => {});
  }
}

async function handleMemberLeaveInvite(member) {
  const guild = member?.guild;
  if (!guild || !member.user || member.user.bot) return;

  const rec = db.get(byKey(guild.id, member.id));
  if (!rec?.inviterId) return;
  db.delete(byKey(guild.id, member.id));

  const stats = getInviteStats(guild.id, rec.inviterId);
  if (!rec.isFake) {
    stats.left += 1;
    saveInviteStats(guild.id, rec.inviterId, stats);
  }

  const cfg = getInviteConfig(guild.id);
  const logCh = cfg.channelId ? guild.channels.cache.get(cfg.channelId) : null;
  if (logCh?.send) {
    const total = getTotalInvites(stats);
    logCh
      .send(`**${member.user.username}** ayrıldı. Davet eden: <@${rec.inviterId}>, güncel toplam: ${total}.`)
      .catch(() => {});
  }
}

function getInviteLeaderboard(guildId) {
  const prefix = `invites_${guildId}_`;
  const rows = [];
  for (const entry of db.all()) {
    if (!entry.id.startsWith(prefix)) continue;
    const userId = entry.id.slice(prefix.length);
    const stats = getInviteStats(guildId, userId);
    rows.push({
      userId,
      ...stats,
      total: getTotalInvites(stats),
    });
  }
  rows.sort((a, b) => b.total - a.total || b.regular - a.regular);
  return rows;
}

module.exports = {
  getInviteConfig,
  saveInviteConfig,
  getInviteStats,
  getTotalInvites,
  saveInviteStats,
  getInviteLeaderboard,
  registerInviteTracker,
  handleMemberJoinInvite,
  handleMemberLeaveInvite,
};
