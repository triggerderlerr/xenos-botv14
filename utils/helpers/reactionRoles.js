const db = require("../database/kv");
const rolePanel = require("./rolePanel");

function storageKey(guildId) {
  return `reactionRoles_${guildId}`;
}

function getReactionRoles(guildId) {
  const data = db.get(storageKey(guildId));
  return data && typeof data === "object" && !Array.isArray(data) ? data : {};
}

function saveReactionRoles(guildId, data) {
  db.set(storageKey(guildId), data);
}

/**
 * Resolves a user/AI-supplied emoji string into a reactable identifier and matching keys.
 * Supports:
 *   - "<:name:123456>" / "<a:name:123456>"
 *   - ":name:" (looked up in guild.emojis.cache)
 *   - raw emoji id "123456"
 *   - Unicode emoji (e.g. "✅")
 */
function resolveEmoji(guild, rawInput) {
  const raw = String(rawInput || "").trim();
  if (!raw) return null;

  const customMatch = raw.match(/^<a?:([a-zA-Z0-9_]+):(\d+)>$/);
  if (customMatch) {
    return { reactValue: raw, id: customMatch[2], name: customMatch[1], key: customMatch[2] };
  }

  const colonMatch = raw.match(/^:([a-zA-Z0-9_]+):$/);
  if (colonMatch) {
    const found = guild?.emojis?.cache?.find((e) => e.name.toLowerCase() === colonMatch[1].toLowerCase());
    if (found) {
      const reactValue = found.animated ? `<a:${found.name}:${found.id}>` : `<:${found.name}:${found.id}>`;
      return { reactValue, id: found.id, name: found.name, key: found.id };
    }
    return { reactValue: null, id: null, name: colonMatch[1], key: colonMatch[1] };
  }

  if (/^\d{15,22}$/.test(raw)) {
    const found = guild?.emojis?.cache?.get(raw);
    if (found) {
      const reactValue = found.animated ? `<a:${found.name}:${found.id}>` : `<:${found.name}:${found.id}>`;
      return { reactValue, id: found.id, name: found.name, key: found.id };
    }
    return { reactValue: raw, id: raw, name: null, key: raw };
  }

  return { reactValue: raw, id: null, name: raw, key: raw };
}

function addMapping(guildId, messageId, emojiKey, roleId) {
  const all = getReactionRoles(guildId);
  if (!all[messageId] || typeof all[messageId] !== "object") {
    all[messageId] = {};
  }
  all[messageId][emojiKey] = roleId;
  saveReactionRoles(guildId, all);
}

function findRoleId(guildId, messageId, emoji) {
  const all = getReactionRoles(guildId);
  const msgMap = all[messageId];
  if (!msgMap || typeof msgMap !== "object") return null;
  if (emoji?.id && msgMap[emoji.id]) return msgMap[emoji.id];
  if (emoji?.name && msgMap[emoji.name]) return msgMap[emoji.name];
  return null;
}

async function handleReaction(reaction, user, add) {
  if (!user || user.bot) return;

  try {
    if (reaction.partial) await reaction.fetch();
    if (reaction.message?.partial) await reaction.message.fetch();
  } catch {
    return;
  }

  const guild = reaction.message?.guild;
  if (!guild) return;

  const roleId = findRoleId(guild.id, reaction.message.id, reaction.emoji);
  if (!roleId) return;

  const role = guild.roles.cache.get(roleId);
  if (!role) return;

  const check = rolePanel.isSafeAssignableRole(guild, role);
  if (!check.ok) return;

  const member = await guild.members.fetch(user.id).catch(() => null);
  if (!member) return;

  if (add) {
    if (!member.roles.cache.has(role.id)) {
      await member.roles.add(role.id, "Reaction role").catch(() => {});
    }
  } else if (member.roles.cache.has(role.id)) {
    await member.roles.remove(role.id, "Reaction role removed").catch(() => {});
  }
}

function registerReactionRoleHandler(client) {
  client.on("messageReactionAdd", (reaction, user) => {
    handleReaction(reaction, user, true).catch(() => {});
  });
  client.on("messageReactionRemove", (reaction, user) => {
    handleReaction(reaction, user, false).catch(() => {});
  });
}

module.exports = {
  getReactionRoles,
  saveReactionRoles,
  resolveEmoji,
  addMapping,
  findRoleId,
  registerReactionRoleHandler,
};
