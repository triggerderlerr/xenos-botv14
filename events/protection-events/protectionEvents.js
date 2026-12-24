const { AuditLogEvent } = require("discord.js");
const db = require("../../utils/database/kv");
const config = require("../../utils/constants/config.json");
const { isTempVoiceChannel } = require("../../utils/tempVoice");

module.exports = async (client) => {
  const updatingChannels = new Set();
  const updatingGuilds = new Set();
  const botCreatedChannels = new Set();

  const isTrustedExecutor = (guild, executorId) => {
    if (!executorId) return false;
    const botOwnerId = process.env.OWNER_ID || config.owner;
    return (
      executorId === client.user?.id ||
      executorId === guild.ownerId ||
      executorId === botOwnerId
    );
  };

  async function isTrustedAction(guild, auditTypes, targetId) {
    const types = Array.isArray(auditTypes) ? auditTypes : [auditTypes];
    for (const type of types) {
      const logs = await guild.fetchAuditLogs({ type, limit: 3 }).catch(() => null);
      if (!logs?.entries) continue;
      for (const entry of logs.entries.values()) {
        if (Date.now() - entry.createdTimestamp > 10000) continue;
        if (targetId && entry.target?.id && entry.target.id !== targetId) continue;
        return isTrustedExecutor(guild, entry.executor?.id);
      }
    }
    return false;
  }

  const serializePerms = (channel) =>
    [...channel.permissionOverwrites.cache.values()]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((p) => ({
        id: p.id,
        type: p.type,
        allow: p.allow.bitfield.toString(),
        deny: p.deny.bitfield.toString(),
      }));

  client.on("channelUpdate", async (oldChannel, newChannel) => {
    const guildId = newChannel.guild?.id;
    if (!guildId || !db.get(`channelGuard_${guildId}`)) return;
    if (isTempVoiceChannel(guildId, newChannel)) return;
    if (updatingChannels.has(newChannel.id)) return;

    const oldPerms = serializePerms(oldChannel);
    const newPerms = serializePerms(newChannel);
    const nameChanged = oldChannel.name !== newChannel.name;
    const permsChanged = JSON.stringify(oldPerms) !== JSON.stringify(newPerms);
    if (!nameChanged && !permsChanged) return;

    const auditTypes = [
      AuditLogEvent.ChannelUpdate,
      AuditLogEvent.ChannelOverwriteCreate,
      AuditLogEvent.ChannelOverwriteUpdate,
      AuditLogEvent.ChannelOverwriteDelete,
    ];
    if (await isTrustedAction(newChannel.guild, auditTypes, newChannel.id)) return;

    updatingChannels.add(newChannel.id);
    try {
      if (permsChanged) {
        await newChannel.permissionOverwrites.set(
          oldPerms.map((p) => ({
            id: p.id,
            type: p.type,
            allow: BigInt(p.allow),
            deny: BigInt(p.deny),
          }))
        );
      }
      if (nameChanged) {
        await newChannel.setName(oldChannel.name);
      }
    } catch (err) {
      console.error("[channelGuard update]", err.message);
    } finally {
      updatingChannels.delete(newChannel.id);
    }
  });

  client.on("guildUpdate", async (oldGuild, newGuild) => {
    const guildId = newGuild.id;
    if (!db.get(`serverGuard_${guildId}`)) return;
    if (updatingGuilds.has(guildId)) return;

    const nameChanged = oldGuild.name !== newGuild.name;
    const iconChanged = oldGuild.icon !== newGuild.icon;
    if (!nameChanged && !iconChanged) return;

    if (await isTrustedAction(newGuild, AuditLogEvent.GuildUpdate, newGuild.id)) return;

    updatingGuilds.add(guildId);
    try {
      if (nameChanged) await newGuild.setName(oldGuild.name);
      if (iconChanged) {
        const iconURL = oldGuild.icon
          ? oldGuild.iconURL({ size: 1024, extension: "png" })
          : null;
        await newGuild.setIcon(iconURL);
      }
    } catch (err) {
      console.error("[serverGuard update]", err.message);
    } finally {
      updatingGuilds.delete(guildId);
    }
  });

  client.on("roleDelete", async (role) => {
    const guildId = role.guild?.id;
    if (!guildId || !db.get(`roleGuard_${guildId}`)) return;
    if (await isTrustedAction(role.guild, AuditLogEvent.RoleDelete, role.id)) return;

    try {
      await role.guild.roles.create({
        name: role.name,
        color: role.color,
        hoist: role.hoist,
        position: role.position,
        permissions: role.permissions,
        mentionable: role.mentionable,
      });
    } catch (err) {
      console.error("[roleGuard delete]", err.message);
    }
  });

  client.on("channelDelete", async (channel) => {
    const guildId = channel.guild?.id;
    if (!guildId || !db.get(`channelGuard_${guildId}`)) return;
    if (isTempVoiceChannel(guildId, channel)) return;
    if (await isTrustedAction(channel.guild, AuditLogEvent.ChannelDelete, channel.id)) return;

    try {
      const newChannel = await channel.guild.channels.create({
        name: channel.name,
        type: channel.type,
        topic: channel.topic,
        nsfw: channel.nsfw,
        parent: channel.parent,
        permissionOverwrites: [...channel.permissionOverwrites.cache.values()].map(
          (p) => ({
            id: p.id,
            type: p.type,
            allow: p.allow,
            deny: p.deny,
          })
        ),
      });
      botCreatedChannels.add(newChannel.id);
      setTimeout(() => botCreatedChannels.delete(newChannel.id), 60000);
    } catch (err) {
      console.error("[channelGuard delete]", err.message);
    }
  });

  client.on("channelCreate", async (channel) => {
    const guildId = channel.guild?.id;
    if (!guildId || !db.get(`channelGuard_${guildId}`)) return;
    if (botCreatedChannels.has(channel.id)) return;
    if (isTempVoiceChannel(guildId, channel)) return;
    if (await isTrustedAction(channel.guild, AuditLogEvent.ChannelCreate, channel.id)) return;

    try {
      await channel.delete().catch(() => {});
    } catch (err) {
      console.error("[channelGuard create]", err.message);
    }
  });
};