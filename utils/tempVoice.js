const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  ModalBuilder,
  OverwriteType,
  PermissionsBitField,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
} = require("discord.js");
const db = require("./database/kv");
const musicManager = require("./music/MusicManager");

const CONFIG_KEY = (guildId) => `jtcConfig_${guildId}`;
const ROOMS_KEY = (guildId) => `jtcRooms_${guildId}`;
const PREFS_KEY = (guildId, userId) => `jtcPrefs_${guildId}_${userId}`;
const ROOMS_PREFIX = "jtcRooms_";
const CONFIG_PREFIX = "jtcConfig_";

const CREATE_COOLDOWN_MS = 4000;
const RENAME_WINDOW_MS = 10 * 60 * 1000;
const RENAME_LIMIT = 2;
const TRANSIENT_TTL_MS = 30 * 1000;
const MAX_CATEGORY_CHANNELS = 50;
const MAX_SAVED_USERS = 25;

const BITRATE_CHOICES = [32, 64, 96, 128, 256, 384];

// Süreç içi kilitleme ve geçici kanal takibi (sıfır setInterval)
const creatingInGuild = new Map();
const transientTempIds = new Set();
const creatingUsers = new Set();
const createCooldowns = new Map();

function markTransient(channelId) {
  if (!channelId) return;
  transientTempIds.add(channelId);
  const timer = setTimeout(() => transientTempIds.delete(channelId), TRANSIENT_TTL_MS);
  if (typeof timer.unref === "function") timer.unref();
}

function getConfig(guildId) {
  return db.get(CONFIG_KEY(guildId)) || null;
}

function saveConfig(guildId, cfg) {
  db.set(CONFIG_KEY(guildId), cfg);
  return cfg;
}

function getRooms(guildId) {
  const rooms = db.get(ROOMS_KEY(guildId));
  return rooms && typeof rooms === "object" && !Array.isArray(rooms) ? rooms : {};
}

function saveRooms(guildId, rooms) {
  if (!rooms || Object.keys(rooms).length === 0) {
    db.delete(ROOMS_KEY(guildId));
    return {};
  }
  db.set(ROOMS_KEY(guildId), rooms);
  return rooms;
}

function getUserPrefs(guildId, userId) {
  if (!guildId || !userId) return null;
  const prefs = db.get(PREFS_KEY(guildId, userId));
  return prefs && typeof prefs === "object" ? prefs : null;
}

function updateUserPrefs(guildId, userId, patch) {
  if (!guildId || !userId || !patch) return null;
  const current = getUserPrefs(guildId, userId) || {};
  const next = { ...current, ...patch };
  if (Array.isArray(next.permitted)) {
    next.permitted = [...new Set(next.permitted)].slice(-MAX_SAVED_USERS);
  }
  if (Array.isArray(next.blocked)) {
    next.blocked = [...new Set(next.blocked)].slice(-MAX_SAVED_USERS);
  }
  db.set(PREFS_KEY(guildId, userId), next);
  return next;
}

function resetUserPrefs(guildId, userId) {
  db.delete(PREFS_KEY(guildId, userId));
  return {
    ok: true,
    message: "🔄 Kayıtlı oda ayarların sıfırlandı. Bir sonraki odan sunucu varsayılanlarıyla açılacak.",
  };
}

function isTempVoiceChannel(guildId, channelOrId) {
  if (!guildId || !channelOrId) return false;
  const channelId = typeof channelOrId === "string" ? channelOrId : channelOrId.id;
  if (!channelId) return false;

  if (transientTempIds.has(channelId)) return true;

  const rooms = getRooms(guildId);
  if (rooms[channelId]) return true;

  if (typeof channelOrId === "object" && (creatingInGuild.get(guildId) || 0) > 0) {
    const cfg = getConfig(guildId);
    if (
      cfg?.enabled &&
      channelOrId.type === ChannelType.GuildVoice &&
      channelOrId.parentId &&
      channelOrId.parentId === cfg.categoryId &&
      channelOrId.id !== cfg.lobbyChannelId
    ) {
      return true;
    }
  }

  return false;
}

function formatRoomName(template, member) {
  const displayName = member?.displayName || member?.user?.username || "Üye";
  const username = member?.user?.username || displayName;
  const tag = member?.user?.tag || username;
  const game =
    member?.presence?.activities?.find((a) => a.type === 0)?.name || "Sohbet";

  const tpl = String(template || "🔊 {user}");
  const formatted = tpl
    .split("{user}").join(displayName)
    .split("{username}").join(username)
    .split("{tag}").join(tag)
    .split("{game}").join(game)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);

  return formatted || `🔊 ${displayName}`.slice(0, 90);
}

// Yalnızca kayıt sistemi (kayıtkur_) kuruluysa kayıtsız rolünü JTC odalarından gizler
function getKayitsizRoleId(guild) {
  const regRecord = db.get(`kayıtkur_${guild.id}`);
  if (!regRecord) return null;
  const roleId = db.get(`otorol_${guild.id}`) || regRecord.kayitsizRoleId;
  if (!roleId || !guild.roles.cache.has(roleId)) return null;
  return roleId;
}

function upsertOverwrite(list, entry) {
  const idx = list.findIndex((ow) => ow.id === entry.id);
  if (idx !== -1) list[idx] = entry;
  else list.push(entry);
}

function patchOverwriteBits(list, id, type, { allow = [], deny = [] } = {}) {
  let allowMask = 0n;
  for (const bit of allow) allowMask |= BigInt(bit);
  let denyMask = 0n;
  for (const bit of deny) denyMask |= BigInt(bit);

  const idx = list.findIndex((ow) => ow.id === id);
  if (idx === -1) {
    list.push({ id, type, allow: allowMask, deny: denyMask });
    return;
  }

  const prev = list[idx];
  const toBits = (v) => {
    if (Array.isArray(v)) return v.reduce((acc, b) => acc | BigInt(b), 0n);
    return BigInt(v || 0);
  };
  let curAllow = toBits(prev.allow);
  let curDeny = toBits(prev.deny);
  curAllow = (curAllow | allowMask) & ~denyMask;
  curDeny = (curDeny | denyMask) & ~allowMask;
  list[idx] = { id, type: prev.type ?? type, allow: curAllow, deny: curDeny };
}

function canManageRoom(member, guild, room) {
  if (!member || !guild || !room) return false;
  return (
    member.id === room.ownerId ||
    member.id === guild.ownerId ||
    member.permissions.has(PermissionsBitField.Flags.Administrator) ||
    member.permissions.has(PermissionsBitField.Flags.ManageChannels)
  );
}

function isProtectedTarget(targetMember, guild, room) {
  if (!targetMember) return true;
  if (targetMember.id === room?.ownerId) return true;
  if (targetMember.id === guild.ownerId) return true;
  if (targetMember.id === guild.client?.user?.id) return true;
  if (
    targetMember.permissions?.has(PermissionsBitField.Flags.Administrator) ||
    targetMember.permissions?.has(PermissionsBitField.Flags.ManageChannels)
  ) {
    return true;
  }
  return false;
}

function getMaxKbps(guild) {
  return Math.max(8, Math.floor((guild?.maximumBitrate || 96000) / 1000));
}

function stopMusicIfInChannel(guildId, channelId) {
  try {
    const queue = musicManager.getQueue(guildId);
    if (queue && queue.voiceChannel?.id === channelId) {
      musicManager.stop(guildId);
    }
  } catch (err) {
    console.error("[JTC] Müzik durdurma hatası:", err.message);
  }
}

function findOwnedActiveRoom(guild, userId) {
  const rooms = getRooms(guild.id);
  let dirty = false;
  let found = null;

  for (const [chId, room] of Object.entries(rooms)) {
    const ch = guild.channels.cache.get(chId);
    if (!ch) {
      delete rooms[chId];
      dirty = true;
      continue;
    }
    if (!found && room.ownerId === userId) {
      found = { channel: ch, room };
    }
  }

  if (dirty) saveRooms(guild.id, rooms);
  return found;
}

function resolveMemberRoom(guild, member, { requireManage = true } = {}) {
  const rooms = getRooms(guild.id);
  const voiceChannelId = member.voice?.channelId;

  let channel = null;
  let room = null;

  if (voiceChannelId && rooms[voiceChannelId]) {
    const ch = guild.channels.cache.get(voiceChannelId);
    if (ch) {
      channel = ch;
      room = rooms[voiceChannelId];
    }
  }

  if (!channel) {
    const owned = findOwnedActiveRoom(guild, member.id);
    if (owned) {
      channel = owned.channel;
      room = owned.room;
    }
  }

  if (!channel || !room) {
    return {
      ok: false,
      message: "Şu anda bir özel ses odasında değilsin ve sahip olduğun aktif bir oda yok.",
    };
  }

  if (requireManage && !canManageRoom(member, guild, room)) {
    return {
      ok: false,
      message: "Bu işlemi yalnızca **oda sahibi** veya kanal yönetme yetkisine sahip yetkililer yapabilir.",
    };
  }

  return { ok: true, channel, room, rooms };
}

// ---------------- KONTROL PANELİ UI ----------------

function buildControlPanelEmbed(guild, room = null, channel = null) {
  if (room && channel) {
    const ownerInRoom = channel.members?.has(room.ownerId);
    const ownerLine = ownerInRoom
      ? `<@${room.ownerId}>`
      : `<@${room.ownerId}> *(odada değil — sahiplenilebilir)*`;
    const statusText = `${room.locked ? "🔒 Kilitli" : "🔓 Açık"} • ${room.hidden ? "👁️‍🗨️ Gizli" : "👁️ Görünür"}`;
    const limitText = channel.userLimit ? `${channel.userLimit} kişi` : "Sınırsız";
    const kbps = Math.round((channel.bitrate || 64000) / 1000);

    return new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle("🎛️ Özel Oda Kontrol Paneli")
      .setDescription(
        `**Oda Sahibi:** ${ownerLine}\n` +
        `**Durum:** ${statusText}\n` +
        `**Limit:** ${limitText} • **Kalite:** ${kbps} kbps\n\n` +
        "Aşağıdaki butonlarla veya `/oda` komutlarıyla odanı yönetebilirsin. Son üye ayrıldığında oda otomatik silinir."
      )
      .setTimestamp();
  }

  const cfg = getConfig(guild.id);
  const lobbyText = cfg?.lobbyChannelId ? `<#${cfg.lobbyChannelId}>` : "oda oluşturma kanalı";

  return new EmbedBuilder()
    .setColor("#2B2D31")
    .setTitle(`${guild.name} — Özel Ses Odası Sistemi`)
    .setDescription(
      `${lobbyText} kanalına katıldığında sana özel bir ses odası otomatik olarak açılır ve içine taşınırsın.\n` +
      "Aşağıdaki butonlar veya `/oda` komutları ile odanı yönetebilirsin:\n\n" +
      "🔒 **Kilitle / Aç** — Yeni katılımları kapat/aç\n" +
      "👁️ **Gizle / Göster** — Odayı kanal listesinden gizle/göster\n" +
      "📝 **İsim** — Oda adını değiştir *(10 dk'da en fazla 2 kez)*\n" +
      "👥 **Limit** — Kişi limitini ayarla *(0 = sınırsız, maks 99)*\n" +
      "📶 **Kalite** — Ses bitrate değerini değiştir\n" +
      "✅ **İzin Ver** — Üyeye özel giriş/görünüm izni ver veya kaldır\n" +
      "🚫 **Engelle** — Üyeyi engelle/çıkar veya engelini kaldır\n" +
      "👢 **Odadan At** — Üyenin odadan bağlantısını kes\n" +
      "👑 **Sahiplen / Devret** — Sahip yoksa devral veya başkasına aktar\n" +
      "📊 **Oda Bilgisi** — Anlık oda detayları ve odayı silme seçeneği"
    )
    .setFooter({ text: "Son üye ayrıldığında oda otomatik silinir." })
    .setTimestamp();
}

function buildControlPanelRows() {
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("jtc_lock").setLabel("Kilitle / Aç").setEmoji("🔒").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("jtc_hide").setLabel("Gizle / Göster").setEmoji("👁️").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("jtc_rename").setLabel("İsim").setEmoji("📝").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("jtc_limit").setLabel("Limit").setEmoji("👥").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("jtc_bitrate").setLabel("Kalite").setEmoji("📶").setStyle(ButtonStyle.Secondary)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("jtc_permit").setLabel("İzin Ver").setEmoji("✅").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("jtc_block").setLabel("Engelle").setEmoji("🚫").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("jtc_kick").setLabel("Odadan At").setEmoji("👢").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("jtc_owner").setLabel("Sahiplen / Devret").setEmoji("👑").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("jtc_info").setLabel("Oda Bilgisi").setEmoji("📊").setStyle(ButtonStyle.Secondary)
  );

  return [row1, row2];
}

async function refreshRoomPanel(guild, channelId) {
  const rooms = getRooms(guild.id);
  const room = rooms[channelId];
  if (!room?.panelMsgId) return;

  const channel = guild.channels.cache.get(channelId);
  if (!channel?.messages?.fetch) return;

  const msg = await channel.messages.fetch(room.panelMsgId).catch(() => null);
  if (!msg) return;

  await msg
    .edit({
      embeds: [buildControlPanelEmbed(guild, room, channel)],
      components: buildControlPanelRows(),
    })
    .catch(() => {});
}

// ---------------- KURULUM & KALDIRMA ----------------

async function setupTempVoice(guild, options = {}) {
  const existingCfg = getConfig(guild.id);
  const createdChannels = Array.isArray(existingCfg?.createdChannels)
    ? [...existingCfg.createdChannels]
    : [];
  const kayitsizRestrictId = getKayitsizRoleId(guild);
  const botId = guild.client.user.id;

  const nameTemplate = String(
    options.nameTemplate ?? existingCfg?.nameTemplate ?? "🔊 {user}"
  ).trim().slice(0, 80) || "🔊 {user}";

  const defaultLimitRaw =
    options.defaultLimit !== undefined ? Number(options.defaultLimit) : (existingCfg?.defaultLimit ?? 0);
  const defaultLimit = Number.isInteger(defaultLimitRaw)
    ? Math.max(0, Math.min(99, defaultLimitRaw))
    : 0;

  const autoTransfer =
    options.autoTransfer !== undefined ? Boolean(options.autoTransfer) : Boolean(existingCfg?.autoTransfer);

  const trackCreated = (id) => {
    if (id && !createdChannels.includes(id)) createdChannels.push(id);
  };

  // 1) Kategori
  let category = options.category || (existingCfg?.categoryId ? guild.channels.cache.get(existingCfg.categoryId) : null);
  if (category && category.type !== ChannelType.GuildCategory) category = null;

  if (!category) {
    const catOverwrites = [
      {
        id: botId,
        type: OverwriteType.Member,
        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.Connect,
          PermissionsBitField.Flags.Speak,
          PermissionsBitField.Flags.MoveMembers,
          PermissionsBitField.Flags.MuteMembers,
          PermissionsBitField.Flags.ManageChannels,
          PermissionsBitField.Flags.SendMessages,
          PermissionsBitField.Flags.EmbedLinks,
          PermissionsBitField.Flags.ReadMessageHistory,
        ],
      },
    ];
    if (kayitsizRestrictId) {
      catOverwrites.push({
        id: kayitsizRestrictId,
        type: OverwriteType.Role,
        deny: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.Connect],
      });
    }

    category = await guild.channels.create({
      name: "🔊 ÖZEL ODALAR",
      type: ChannelType.GuildCategory,
      permissionOverwrites: catOverwrites,
      reason: "Join-to-Create sistemi kurulumu",
    });
    trackCreated(category.id);
  } else if (kayitsizRestrictId) {
    await category.permissionOverwrites
      .edit(kayitsizRestrictId, { ViewChannel: false, Connect: false })
      .catch(() => {});
  }

  // 2) Lobi ses kanalı (userLimit 0 olmalı ki eşzamanlı katılanlar engellenmesin)
  let lobbyChannel =
    options.lobbyChannel ||
    (existingCfg?.lobbyChannelId ? guild.channels.cache.get(existingCfg.lobbyChannelId) : null);
  if (lobbyChannel && lobbyChannel.type !== ChannelType.GuildVoice) lobbyChannel = null;

  if (!lobbyChannel) {
    const lobbyOverwrites = [
      {
        id: guild.id,
        type: OverwriteType.Role,
        allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.Connect],
        deny: [PermissionsBitField.Flags.Speak, PermissionsBitField.Flags.SendMessages],
      },
      {
        id: botId,
        type: OverwriteType.Member,
        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.Connect,
          PermissionsBitField.Flags.MoveMembers,
          PermissionsBitField.Flags.ManageChannels,
        ],
      },
    ];
    if (kayitsizRestrictId) {
      lobbyOverwrites.push({
        id: kayitsizRestrictId,
        type: OverwriteType.Role,
        deny: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.Connect],
      });
    }

    lobbyChannel = await guild.channels.create({
      name: "➕ Oda Oluştur",
      type: ChannelType.GuildVoice,
      parent: category.id,
      userLimit: 0,
      permissionOverwrites: lobbyOverwrites,
      reason: "Join-to-Create sistemi kurulumu",
    });
    trackCreated(lobbyChannel.id);
  }

  // 3) Kalıcı kontrol paneli metin kanalı (#oda-kontrol)
  let panelChannel =
    options.panelChannel ||
    (existingCfg?.panelChannelId ? guild.channels.cache.get(existingCfg.panelChannelId) : null);
  if (panelChannel && panelChannel.type !== ChannelType.GuildText) panelChannel = null;

  if (!panelChannel && options.createPanel !== false) {
    const panelOverwrites = [
      {
        id: guild.id,
        type: OverwriteType.Role,
        allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ReadMessageHistory],
        deny: [PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.AddReactions],
      },
      {
        id: botId,
        type: OverwriteType.Member,
        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.SendMessages,
          PermissionsBitField.Flags.EmbedLinks,
          PermissionsBitField.Flags.ManageMessages,
          PermissionsBitField.Flags.ReadMessageHistory,
        ],
      },
    ];
    if (kayitsizRestrictId) {
      panelOverwrites.push({
        id: kayitsizRestrictId,
        type: OverwriteType.Role,
        deny: [PermissionsBitField.Flags.ViewChannel],
      });
    }

    panelChannel = await guild.channels.create({
      name: "🎛️・oda-kontrol",
      type: ChannelType.GuildText,
      parent: category.id,
      topic: "Özel ses odanı aşağıdaki butonlarla veya /oda komutlarıyla yönetebilirsin.",
      permissionOverwrites: panelOverwrites,
      reason: "Join-to-Create sistemi kurulumu",
    });
    trackCreated(panelChannel.id);
  }

  const nextCfg = {
    enabled: true,
    categoryId: category.id,
    lobbyChannelId: lobbyChannel.id,
    panelChannelId: panelChannel?.id || null,
    panelMessageId: existingCfg?.panelMessageId || null,
    createdChannels,
    nameTemplate,
    defaultLimit,
    autoTransfer,
  };
  saveConfig(guild.id, nextCfg);

  if (panelChannel?.send) {
    let sentMsg = null;
    if (nextCfg.panelMessageId) {
      const oldMsg = await panelChannel.messages.fetch(nextCfg.panelMessageId).catch(() => null);
      if (oldMsg) {
        sentMsg = await oldMsg
          .edit({ embeds: [buildControlPanelEmbed(guild)], components: buildControlPanelRows() })
          .catch(() => null);
      }
    }
    if (!sentMsg) {
      sentMsg = await panelChannel
        .send({ embeds: [buildControlPanelEmbed(guild)], components: buildControlPanelRows() })
        .catch(() => null);
    }
    if (sentMsg) {
      nextCfg.panelMessageId = sentMsg.id;
      saveConfig(guild.id, nextCfg);
    }
  }

  return { config: nextCfg, category, lobbyChannel, panelChannel };
}

async function teardownTempVoice(guild, { deleteChannels = false } = {}) {
  const guildId = guild.id;
  const cfg = getConfig(guildId);
  const rooms = getRooms(guildId);

  let deletedRooms = 0;
  for (const chId of Object.keys(rooms)) {
    stopMusicIfInChannel(guildId, chId);
    markTransient(chId);
    const ch = guild.channels.cache.get(chId);
    if (ch) {
      await ch.delete("Özel oda sistemi kaldırıldı").then(() => deletedRooms++).catch(() => {});
    }
  }

  let deletedSetupChannels = 0;
  if (deleteChannels && Array.isArray(cfg?.createdChannels)) {
    for (const chId of [...cfg.createdChannels].reverse()) {
      const ch = guild.channels.cache.get(chId);
      if (ch) {
        await ch.delete("Özel oda sistemi kaldırıldı").then(() => deletedSetupChannels++).catch(() => {});
      }
    }
  }

  db.delete(ROOMS_KEY(guildId));
  db.delete(CONFIG_KEY(guildId));

  const prefsPrefix = `jtcPrefs_${guildId}_`;
  for (const entry of db.all()) {
    if (entry.id.startsWith(prefsPrefix)) db.delete(entry.id);
  }

  return { deletedRooms, deletedSetupChannels };
}

// ---------------- ORTAK ODA İŞLEMLERİ ----------------

async function setRoomLock(guild, channel, room, lockBool, actorId = null) {
  await channel.permissionOverwrites.edit(guild.id, {
    Connect: lockBool ? false : null,
  });
  const rooms = getRooms(guild.id);
  if (rooms[channel.id]) {
    rooms[channel.id].locked = Boolean(lockBool);
    saveRooms(guild.id, rooms);
  }
  if (!actorId || actorId === room.ownerId) {
    updateUserPrefs(guild.id, room.ownerId, { locked: Boolean(lockBool) });
  }
  await refreshRoomPanel(guild, channel.id);
  return {
    ok: true,
    message: lockBool
      ? "🔒 Oda **kilitlendi**. Artık yalnızca izin verilen üyeler katılabilir."
      : "🔓 Oda kilidi **açıldı**. Artık herkes katılabilir.",
  };
}

async function setRoomHide(guild, channel, room, hideBool, actorId = null) {
  await channel.permissionOverwrites.edit(guild.id, {
    ViewChannel: hideBool ? false : null,
  });
  if (!hideBool) {
    const kayitsizId = getKayitsizRoleId(guild);
    if (kayitsizId) {
      await channel.permissionOverwrites
        .edit(kayitsizId, { ViewChannel: false, Connect: false })
        .catch(() => {});
    }
  }
  const rooms = getRooms(guild.id);
  if (rooms[channel.id]) {
    rooms[channel.id].hidden = Boolean(hideBool);
    saveRooms(guild.id, rooms);
  }
  if (!actorId || actorId === room.ownerId) {
    updateUserPrefs(guild.id, room.ownerId, { hidden: Boolean(hideBool) });
  }
  await refreshRoomPanel(guild, channel.id);
  return {
    ok: true,
    message: hideBool
      ? "👁️‍🗨️ Oda **gizlendi**. Artık yalnızca izin verilen üyeler görebilir."
      : "👁️ Oda tekrar **görünür** hale getirildi.",
  };
}

async function renameRoom(guild, channel, room, rawName, actorId = null) {
  const cleanName = String(rawName || "").replace(/\s+/g, " ").trim();
  if (cleanName.length < 2 || cleanName.length > 90) {
    return { ok: false, message: "Oda adı **2 ile 90 karakter** arasında olmalıdır." };
  }

  const now = Date.now();
  const recent = Array.isArray(room.renameTimestamps)
    ? room.renameTimestamps.filter((ts) => now - ts < RENAME_WINDOW_MS)
    : [];

  if (recent.length >= RENAME_LIMIT) {
    const nextTs = Math.ceil((recent[0] + RENAME_WINDOW_MS) / 1000);
    return {
      ok: false,
      message: `⏳ Discord kanal adı sınırına ulaşıldı (10 dakikada en fazla 2 kez). Tekrar deneme: <t:${nextTs}:R>`,
    };
  }

  await channel.setName(cleanName);
  recent.push(now);

  const rooms = getRooms(guild.id);
  if (rooms[channel.id]) {
    rooms[channel.id].renameTimestamps = recent;
    saveRooms(guild.id, rooms);
  }
  if (!actorId || actorId === room.ownerId) {
    updateUserPrefs(guild.id, room.ownerId, { name: cleanName });
  }
  await refreshRoomPanel(guild, channel.id);
  return { ok: true, message: `📝 Oda adı **${cleanName}** olarak güncellendi.` };
}

async function setRoomLimit(guild, channel, room, rawLimit, actorId = null) {
  const limit = Number(rawLimit);
  if (!Number.isInteger(limit) || limit < 0 || limit > 99) {
    return { ok: false, message: "Kişi limiti **0** (sınırsız) ile **99** arasında bir tam sayı olmalıdır." };
  }

  await channel.setUserLimit(limit);
  if (!actorId || actorId === room.ownerId) {
    updateUserPrefs(guild.id, room.ownerId, { userLimit: limit });
  }
  await refreshRoomPanel(guild, channel.id);
  return {
    ok: true,
    message: limit === 0
      ? "👥 Kişi limiti **sınırsız** olarak ayarlandı."
      : `👥 Kişi limiti **${limit}** olarak ayarlandı.`,
  };
}

async function setRoomBitrate(guild, channel, room, rawKbps, actorId = null) {
  const kbps = Number(rawKbps);
  const maxKbps = getMaxKbps(guild);
  if (!Number.isInteger(kbps) || kbps < 8) {
    return { ok: false, message: "Geçersiz ses kalitesi (minimum 8 kbps)." };
  }
  if (kbps > maxKbps) {
    return {
      ok: false,
      message: `Bu sunucunun izin verdiği maksimum ses kalitesi **${maxKbps} kbps**. Daha düşük bir değer seç.`,
    };
  }

  await channel.setBitrate(kbps * 1000);
  if (!actorId || actorId === room.ownerId) {
    updateUserPrefs(guild.id, room.ownerId, { bitrate: kbps * 1000 });
  }
  await refreshRoomPanel(guild, channel.id);
  return { ok: true, message: `📶 Ses kalitesi **${kbps} kbps** olarak ayarlandı.` };
}

async function permitMember(guild, channel, room, targetMember, mode = "toggle", actorId = null) {
  if (!targetMember) return { ok: false, message: "Üye bulunamadı." };
  if (targetMember.id === room.ownerId) {
    return { ok: false, message: "Oda sahibinin zaten tam izni var." };
  }

  const rooms = getRooms(guild.id);
  const stored = rooms[channel.id];
  if (!stored) return { ok: false, message: "Oda kaydı bulunamadı." };

  const permitted = new Set(Array.isArray(stored.permitted) ? stored.permitted : []);
  const blocked = new Set(Array.isArray(stored.blocked) ? stored.blocked : []);
  const shouldGrant = mode === "grant" ? true : mode === "revoke" ? false : !permitted.has(targetMember.id);

  if (shouldGrant) {
    blocked.delete(targetMember.id);
    permitted.add(targetMember.id);
    await channel.permissionOverwrites.edit(targetMember.id, {
      ViewChannel: true,
      Connect: true,
      Speak: true,
    });
  } else {
    permitted.delete(targetMember.id);
    if (targetMember.id !== stored.ownerId) {
      await channel.permissionOverwrites.delete(targetMember.id).catch(() => {});
    }
  }

  stored.permitted = [...permitted];
  stored.blocked = [...blocked];
  saveRooms(guild.id, rooms);
  if (!actorId || actorId === stored.ownerId) {
    updateUserPrefs(guild.id, stored.ownerId, {
      permitted: stored.permitted,
      blocked: stored.blocked,
    });
  }
  await refreshRoomPanel(guild, channel.id);

  return {
    ok: true,
    message: shouldGrant
      ? `✅ <@${targetMember.id}> için özel giriş ve görünüm izni verildi.`
      : `➖ <@${targetMember.id}> kullanıcısının özel izni kaldırıldı.`,
  };
}

async function blockMember(guild, channel, room, targetMember, mode = "toggle", actorId = null) {
  if (!targetMember) return { ok: false, message: "Üye bulunamadı." };
  if (isProtectedTarget(targetMember, guild, room)) {
    return { ok: false, message: "Bu kullanıcıyı engelleyemezsin (oda sahibi veya yetkili)." };
  }

  const rooms = getRooms(guild.id);
  const stored = rooms[channel.id];
  if (!stored) return { ok: false, message: "Oda kaydı bulunamadı." };

  const permitted = new Set(Array.isArray(stored.permitted) ? stored.permitted : []);
  const blocked = new Set(Array.isArray(stored.blocked) ? stored.blocked : []);
  const shouldBlock = mode === "block" ? true : mode === "unblock" ? false : !blocked.has(targetMember.id);

  if (shouldBlock) {
    permitted.delete(targetMember.id);
    blocked.add(targetMember.id);
    await channel.permissionOverwrites.edit(targetMember.id, {
      Connect: false,
      ViewChannel: stored.hidden ? false : null,
    });
    if (targetMember.voice?.channelId === channel.id) {
      await targetMember.voice.disconnect("Özel odadan engellendi").catch(() => {});
    }
  } else {
    blocked.delete(targetMember.id);
    await channel.permissionOverwrites.delete(targetMember.id).catch(() => {});
  }

  stored.permitted = [...permitted];
  stored.blocked = [...blocked];
  saveRooms(guild.id, rooms);
  if (!actorId || actorId === stored.ownerId) {
    updateUserPrefs(guild.id, stored.ownerId, {
      permitted: stored.permitted,
      blocked: stored.blocked,
    });
  }
  await refreshRoomPanel(guild, channel.id);

  return {
    ok: true,
    message: shouldBlock
      ? `🚫 <@${targetMember.id}> bu odadan engellendi.`
      : `🔓 <@${targetMember.id}> kullanıcısının engeli kaldırıldı.`,
  };
}

async function kickFromRoom(guild, channel, room, targetMember) {
  if (!targetMember) return { ok: false, message: "Üye bulunamadı." };
  if (isProtectedTarget(targetMember, guild, room)) {
    return { ok: false, message: "Bu kullanıcıyı odadan çıkaramazsın (oda sahibi veya yetkili)." };
  }
  if (targetMember.voice?.channelId !== channel.id) {
    return { ok: false, message: `<@${targetMember.id}> şu anda bu odada değil.` };
  }

  await targetMember.voice.disconnect("Özel odadan çıkarıldı");
  return { ok: true, message: `👢 <@${targetMember.id}> odadan çıkarıldı.` };
}

async function applyOwnerChange(guild, channel, newOwnerId) {
  const rooms = getRooms(guild.id);
  const stored = rooms[channel.id];
  if (!stored) return { ok: false, message: "Oda kaydı bulunamadı." };

  const oldOwnerId = stored.ownerId;
  const permitted = new Set(Array.isArray(stored.permitted) ? stored.permitted : []);
  const blocked = new Set(Array.isArray(stored.blocked) ? stored.blocked : []);

  if (oldOwnerId && oldOwnerId !== newOwnerId && !permitted.has(oldOwnerId)) {
    await channel.permissionOverwrites.delete(oldOwnerId).catch(() => {});
  }

  blocked.delete(newOwnerId);
  await channel.permissionOverwrites.edit(newOwnerId, {
    ViewChannel: true,
    Connect: true,
    Speak: true,
    Stream: true,
    UseVAD: true,
    SendMessages: true,
    ReadMessageHistory: true,
  });

  stored.ownerId = newOwnerId;
  stored.permitted = [...permitted];
  stored.blocked = [...blocked];
  saveRooms(guild.id, rooms);
  await refreshRoomPanel(guild, channel.id);
  return { ok: true, oldOwnerId };
}

async function claimRoom(guild, channel, room, claimerMember) {
  if (claimerMember.voice?.channelId !== channel.id) {
    return { ok: false, message: "Odayı sahiplenmek için bu ses odasının içinde olmalısın." };
  }
  if (room.ownerId === claimerMember.id) {
    return { ok: false, message: "Bu odanın sahibi zaten sensin." };
  }
  if (channel.members.has(room.ownerId)) {
    return { ok: false, message: `Oda sahibi (<@${room.ownerId}>) hâlâ odada olduğu için sahiplenemezsin.` };
  }
  if (Array.isArray(room.blocked) && room.blocked.includes(claimerMember.id)) {
    return { ok: false, message: "Bu odadan engelli olduğun için sahiplenemezsin." };
  }

  const res = await applyOwnerChange(guild, channel, claimerMember.id);
  if (!res.ok) return res;
  return { ok: true, message: `👑 Odanın yeni sahibi artık <@${claimerMember.id}>!` };
}

async function transferRoomOwnership(guild, channel, room, targetMember) {
  if (!targetMember || targetMember.user?.bot) {
    return { ok: false, message: "Geçerli bir üye seçmelisin (botlara devredilemez)." };
  }
  if (targetMember.id === room.ownerId) {
    return { ok: false, message: "Bu kullanıcı zaten oda sahibi." };
  }
  if (targetMember.voice?.channelId !== channel.id) {
    return { ok: false, message: `<@${targetMember.id}> odada olmadığı için sahiplik devredilemez.` };
  }

  const res = await applyOwnerChange(guild, channel, targetMember.id);
  if (!res.ok) return res;
  return { ok: true, message: `👑 Oda sahipliği <@${targetMember.id}> kullanıcısına devredildi.` };
}

async function deleteRoom(guild, channel) {
  stopMusicIfInChannel(guild.id, channel.id);
  const rooms = getRooms(guild.id);
  delete rooms[channel.id];
  saveRooms(guild.id, rooms);
  markTransient(channel.id);
  await channel.delete("Oda sahibi/yetkili tarafından silindi");
  return { ok: true, message: "🗑️ Özel oda silindi." };
}

function buildRoomInfoPayload(guild, member, channel, room) {
  const permittedList = Array.isArray(room.permitted) && room.permitted.length
    ? room.permitted.map((id) => `<@${id}>`).join(", ").slice(0, 1000)
    : "—";
  const blockedList = Array.isArray(room.blocked) && room.blocked.length
    ? room.blocked.map((id) => `<@${id}>`).join(", ").slice(0, 1000)
    : "—";
  const membersCount = channel.members ? [...channel.members.values()].filter((m) => !m.user?.bot).length : 0;
  const createdTs = Math.floor((room.createdAt || Date.now()) / 1000);
  const kbps = Math.round((channel.bitrate || 64000) / 1000);
  const hasSavedPrefs = Boolean(getUserPrefs(guild.id, room.ownerId));

  const embed = new EmbedBuilder()
    .setColor("#2B2D31")
    .setTitle(`📊 ${channel.name}`)
    .addFields(
      { name: "Oda Sahibi", value: `<@${room.ownerId}>`, inline: true },
      { name: "Durum", value: `${room.locked ? "🔒 Kilitli" : "🔓 Açık"} • ${room.hidden ? "👁️‍🗨️ Gizli" : "👁️ Görünür"}`, inline: true },
      { name: "Doluluk", value: `${membersCount} / ${channel.userLimit || "∞"}`, inline: true },
      { name: "Ses Kalitesi", value: `${kbps} kbps`, inline: true },
      { name: "Oluşturulma", value: `<t:${createdTs}:R>`, inline: true },
      { name: "Kayıtlı Ayar", value: hasSavedPrefs ? "Var *(sonraki odada otomatik uygulanır)*" : "Varsayılan", inline: true },
      { name: "İzin Verilenler", value: permittedList, inline: false },
      { name: "Engellenenler", value: blockedList, inline: false }
    )
    .setTimestamp();

  const rowButtons = [];
  if (canManageRoom(member, guild, room)) {
    rowButtons.push(
      new ButtonBuilder()
        .setCustomId(`jtc_del_${channel.id}`)
        .setLabel("Odayı Sil")
        .setEmoji("🗑️")
        .setStyle(ButtonStyle.Danger)
    );
  }
  if (member.id === room.ownerId) {
    rowButtons.push(
      new ButtonBuilder()
        .setCustomId("jtc_reset_prefs")
        .setLabel("Kayıtlı Ayarları Sıfırla")
        .setEmoji("🔄")
        .setStyle(ButtonStyle.Secondary)
    );
  }

  const components = rowButtons.length
    ? [new ActionRowBuilder().addComponents(rowButtons)]
    : [];

  return { embeds: [embed], components, ephemeral: true };
}

// ---------------- ODA OLUŞTURMA & YAŞAM DÖNGÜSÜ ----------------

async function createTempRoomForMember(guild, member, cfg) {
  const guildId = guild.id;
  if (!member || member.user?.bot) return;

  // Kullanıcının zaten aktif odası varsa direkt oraya taşı
  const existing = findOwnedActiveRoom(guild, member.id);
  if (existing) {
    await member.voice.setChannel(existing.channel).catch(() => {});
    return;
  }

  if (creatingUsers.has(member.id)) return;

  const now = Date.now();
  const lastCreated = createCooldowns.get(member.id) || 0;
  if (now - lastCreated < CREATE_COOLDOWN_MS) {
    await member.voice.disconnect("Özel oda oluşturma bekleme süresi").catch(() => {});
    return;
  }

  const category = cfg.categoryId ? guild.channels.cache.get(cfg.categoryId) : null;
  if (category) {
    const childCount = guild.channels.cache.filter((c) => c.parentId === category.id).size;
    if (childCount >= MAX_CATEGORY_CHANNELS) {
      console.warn(`[JTC] Kategori 50 kanal limitine ulaştı: ${guild.name}`);
      await member.voice.disconnect("Özel oda kategorisi dolu").catch(() => {});
      return;
    }
  }

  creatingUsers.add(member.id);
  createCooldowns.set(member.id, now);
  if (createCooldowns.size > 1000) {
    for (const [uid, ts] of createCooldowns) {
      if (now - ts > 60000) createCooldowns.delete(uid);
    }
  }

  creatingInGuild.set(guildId, (creatingInGuild.get(guildId) || 0) + 1);
  let created = null;

  try {
    const prefs = getUserPrefs(guildId, member.id);
    const isLocked = Boolean(prefs?.locked);
    const isHidden = Boolean(prefs?.hidden);
    const roomName = prefs?.name
      ? String(prefs.name).slice(0, 90)
      : formatRoomName(cfg.nameTemplate, member);
    const userLimit = Number.isInteger(prefs?.userLimit)
      ? Math.max(0, Math.min(99, prefs.userLimit))
      : (cfg.defaultLimit > 0 ? cfg.defaultLimit : 0);
    const bitrate = Number.isInteger(prefs?.bitrate)
      ? Math.max(8000, Math.min(prefs.bitrate, guild.maximumBitrate || 96000))
      : undefined;

    const overwrites = category
      ? [...category.permissionOverwrites.cache.values()].map((ow) => ({
          id: ow.id,
          type: ow.type,
          allow: ow.allow.bitfield,
          deny: ow.deny.bitfield,
        }))
      : [];

    if (isLocked) {
      patchOverwriteBits(overwrites, guild.id, OverwriteType.Role, {
        deny: [PermissionsBitField.Flags.Connect],
      });
    }
    if (isHidden) {
      patchOverwriteBits(overwrites, guild.id, OverwriteType.Role, {
        deny: [PermissionsBitField.Flags.ViewChannel],
      });
    }

    const kayitsizId = getKayitsizRoleId(guild);
    if (kayitsizId) {
      upsertOverwrite(overwrites, {
        id: kayitsizId,
        type: OverwriteType.Role,
        deny: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.Connect],
      });
    }

    const activePermitted = [];
    const activeBlocked = [];

    if (Array.isArray(prefs?.permitted)) {
      for (const uid of prefs.permitted.slice(-MAX_SAVED_USERS)) {
        if (!uid || uid === member.id) continue;
        const target = guild.members.cache.get(uid) || await guild.members.fetch(uid).catch(() => null);
        if (!target) continue;
        activePermitted.push(uid);
        upsertOverwrite(overwrites, {
          id: uid,
          type: OverwriteType.Member,
          allow: [
            PermissionsBitField.Flags.ViewChannel,
            PermissionsBitField.Flags.Connect,
            PermissionsBitField.Flags.Speak,
          ],
        });
      }
    }

    if (Array.isArray(prefs?.blocked)) {
      for (const uid of prefs.blocked.slice(-MAX_SAVED_USERS)) {
        if (!uid || uid === member.id || activePermitted.includes(uid)) continue;
        const target = guild.members.cache.get(uid) || await guild.members.fetch(uid).catch(() => null);
        if (!target || isProtectedTarget(target, guild, { ownerId: member.id })) continue;
        activeBlocked.push(uid);
        upsertOverwrite(overwrites, {
          id: uid,
          type: OverwriteType.Member,
          deny: isHidden
            ? [PermissionsBitField.Flags.Connect, PermissionsBitField.Flags.ViewChannel]
            : [PermissionsBitField.Flags.Connect],
        });
      }
    }

    // Bot ve oda sahibi her zaman tam yetkiyle kalmalı (hiçbir kayıtlı ayar kilitleyemez)
    upsertOverwrite(overwrites, {
      id: guild.client.user.id,
      type: OverwriteType.Member,
      allow: [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.Connect,
        PermissionsBitField.Flags.Speak,
        PermissionsBitField.Flags.MoveMembers,
        PermissionsBitField.Flags.MuteMembers,
        PermissionsBitField.Flags.ManageChannels,
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.EmbedLinks,
        PermissionsBitField.Flags.ReadMessageHistory,
      ],
    });

    upsertOverwrite(overwrites, {
      id: member.id,
      type: OverwriteType.Member,
      allow: [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.Connect,
        PermissionsBitField.Flags.Speak,
        PermissionsBitField.Flags.Stream,
        PermissionsBitField.Flags.UseVAD,
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.ReadMessageHistory,
      ],
    });

    const createOptions = {
      name: roomName,
      type: ChannelType.GuildVoice,
      parent: category ? category.id : undefined,
      userLimit: userLimit > 0 ? userLimit : undefined,
      permissionOverwrites: overwrites,
      reason: `Özel oda: ${member.user.tag}`,
    };
    if (bitrate) createOptions.bitrate = bitrate;

    created = await guild.channels.create(createOptions);

    markTransient(created.id);

    const rooms = getRooms(guildId);
    const roomData = {
      ownerId: member.id,
      createdAt: Date.now(),
      locked: isLocked,
      hidden: isHidden,
      permitted: activePermitted,
      blocked: activeBlocked,
      renameTimestamps: [],
      panelMsgId: null,
    };
    rooms[created.id] = roomData;
    saveRooms(guildId, rooms);

    if (member.voice?.channelId) {
      await member.voice.setChannel(created).catch(() => null);
    }

    // Taşınma tamamlanmadan kullanıcı çıktıysa kanalı hemen temizle
    const refreshed = guild.channels.cache.get(created.id);
    const humanCount = refreshed
      ? [...refreshed.members.values()].filter((m) => !m.user?.bot).length
      : 0;

    if (humanCount === 0 && !member.voice?.channelId) {
      const latestRooms = getRooms(guildId);
      delete latestRooms[created.id];
      saveRooms(guildId, latestRooms);
      await created.delete("Kullanıcı oda oluşturulurken ayrıldı").catch(() => {});
      return;
    }

    // Ses içi sohbete kontrol panelini gönder
    if (created.send) {
      const greeting = prefs
        ? `<@${member.id}> özel odan kayıtlı ayarlarınla hazır!`
        : `<@${member.id}> özel odan hazır!`;
      const panelMsg = await created
        .send({
          content: greeting,
          embeds: [buildControlPanelEmbed(guild, roomData, created)],
          components: buildControlPanelRows(),
        })
        .catch(() => null);
      if (panelMsg) {
        const latestRooms = getRooms(guildId);
        if (latestRooms[created.id]) {
          latestRooms[created.id].panelMsgId = panelMsg.id;
          saveRooms(guildId, latestRooms);
        }
      }
    }
  } catch (err) {
    console.error("[JTC create]", err.message);
    if (created) {
      const rooms = getRooms(guildId);
      delete rooms[created.id];
      saveRooms(guildId, rooms);
      await created.delete("Oda kurulum hatası").catch(() => {});
    }
  } finally {
    const left = (creatingInGuild.get(guildId) || 1) - 1;
    if (left <= 0) creatingInGuild.delete(guildId);
    else creatingInGuild.set(guildId, left);
    creatingUsers.delete(member.id);
  }
}

async function handleVoiceLeave(guild, oldChannelId, leavingMemberId) {
  const guildId = guild.id;
  const rooms = getRooms(guildId);
  const room = rooms[oldChannelId];
  if (!room) return;

  const oldChannel = guild.channels.cache.get(oldChannelId);
  if (!oldChannel) {
    delete rooms[oldChannelId];
    saveRooms(guildId, rooms);
    return;
  }

  const humans = [...oldChannel.members.values()].filter((m) => !m.user?.bot);
  if (humans.length === 0) {
    stopMusicIfInChannel(guildId, oldChannelId);
    delete rooms[oldChannelId];
    saveRooms(guildId, rooms);
    markTransient(oldChannelId);
    await oldChannel.delete("Özel oda boşaldığı için silindi").catch(() => {});
    return;
  }

  if (leavingMemberId === room.ownerId) {
    const cfg = getConfig(guildId);
    if (cfg?.autoTransfer) {
      const nextOwner = humans[0];
      await applyOwnerChange(guild, oldChannel, nextOwner.id).catch(() => {});
      await oldChannel
        .send({ content: `👑 Önceki oda sahibi ayrıldığı için oda sahipliği otomatik olarak <@${nextOwner.id}> kullanıcısına geçti.` })
        .catch(() => {});
    } else {
      await refreshRoomPanel(guild, oldChannelId);
      await oldChannel
        .send({ content: "👑 Oda sahibi ayrıldı. Odadaki herhangi bir üye **Sahiplen / Devret** butonuyla veya `/oda sahiplen` komutuyla odayı devralabilir." })
        .catch(() => {});
    }
  }
}

async function cleanupOrphanRoomsOnReady(client) {
  const roomEntries = db.all().filter((e) => e.id.startsWith(ROOMS_PREFIX) && e.data && typeof e.data === "object");

  for (const entry of roomEntries) {
    const guildId = entry.id.slice(ROOMS_PREFIX.length);
    const guild = client.guilds.cache.get(guildId);
    if (!guild) continue;

    const rooms = { ...entry.data };
    let dirty = false;

    for (const chId of Object.keys(rooms)) {
      const ch = guild.channels.cache.get(chId);
      if (!ch) {
        delete rooms[chId];
        dirty = true;
        continue;
      }
      const humans = [...ch.members.values()].filter((m) => !m.user?.bot);
      if (humans.length === 0) {
        markTransient(chId);
        delete rooms[chId];
        dirty = true;
        await ch.delete("Yeniden başlatma sonrası boş özel oda temizliği").catch(() => {});
      }
    }

    if (dirty) saveRooms(guildId, rooms);
  }

  // Bot yeniden başlarken lobide bekleyen üyelere oda aç
  const cfgEntries = db.all().filter((e) => e.id.startsWith(CONFIG_PREFIX) && e.data?.enabled);
  for (const entry of cfgEntries) {
    const guildId = entry.id.slice(CONFIG_PREFIX.length);
    const guild = client.guilds.cache.get(guildId);
    if (!guild) continue;
    const cfg = entry.data;
    const lobby = cfg.lobbyChannelId ? guild.channels.cache.get(cfg.lobbyChannelId) : null;
    if (!lobby?.members) continue;

    for (const member of lobby.members.values()) {
      if (!member.user?.bot) {
        await createTempRoomForMember(guild, member, cfg);
      }
    }
  }
}

// ---------------- ETKİLEŞİM YÖNETİCİSİ ----------------

function getRoomByIdForInteraction(guild, channelId, member, { requireManage = true } = {}) {
  const rooms = getRooms(guild.id);
  const room = rooms[channelId];
  const channel = guild.channels.cache.get(channelId);
  if (!room || !channel) {
    return { ok: false, message: "Bu özel oda artık mevcut değil." };
  }
  if (requireManage && !canManageRoom(member, guild, room)) {
    return {
      ok: false,
      message: "Bu işlemi yalnızca **oda sahibi** veya kanal yönetme yetkisine sahip yetkililer yapabilir.",
    };
  }
  return { ok: true, channel, room };
}

async function handleTempVoiceInteraction(interaction) {
  const { customId, guild, member } = interaction;
  if (!guild || !member || !customId || !customId.startsWith("jtc_")) return;

  try {
    // 1) Modal gönderimleri (İsim & Limit)
    if (interaction.isModalSubmit()) {
      if (customId.startsWith("jtc_modal_rename_")) {
        const chId = customId.slice("jtc_modal_rename_".length);
        const found = getRoomByIdForInteraction(guild, chId, member);
        if (!found.ok) return interaction.reply({ content: found.message, ephemeral: true });
        const name = interaction.fields.getTextInputValue("jtc_name_input");
        const res = await renameRoom(guild, found.channel, found.room, name, member.id);
        return interaction.reply({ content: res.message, ephemeral: true });
      }

      if (customId.startsWith("jtc_modal_limit_")) {
        const chId = customId.slice("jtc_modal_limit_".length);
        const found = getRoomByIdForInteraction(guild, chId, member);
        if (!found.ok) return interaction.reply({ content: found.message, ephemeral: true });
        const rawLimit = interaction.fields.getTextInputValue("jtc_limit_input").trim();
        const res = await setRoomLimit(guild, found.channel, found.room, rawLimit, member.id);
        return interaction.reply({ content: res.message, ephemeral: true });
      }
      return;
    }

    // 2) Kullanıcı seçici menüleri (İzin Ver & Engelle)
    if (interaction.isUserSelectMenu()) {
      if (customId.startsWith("jtc_sel_permit_")) {
        const chId = customId.slice("jtc_sel_permit_".length);
        const found = getRoomByIdForInteraction(guild, chId, member);
        if (!found.ok) return interaction.update({ content: found.message, components: [] });
        const target = await guild.members.fetch(interaction.values[0]).catch(() => null);
        const res = await permitMember(guild, found.channel, found.room, target, "toggle", member.id);
        return interaction.update({ content: res.message, components: [] });
      }

      if (customId.startsWith("jtc_sel_block_")) {
        const chId = customId.slice("jtc_sel_block_".length);
        const found = getRoomByIdForInteraction(guild, chId, member);
        if (!found.ok) return interaction.update({ content: found.message, components: [] });
        const target = await guild.members.fetch(interaction.values[0]).catch(() => null);
        const res = await blockMember(guild, found.channel, found.room, target, "toggle", member.id);
        return interaction.update({ content: res.message, components: [] });
      }
      return;
    }

    // 3) Metin seçici menüleri (Kalite, Odadan At, Devret)
    if (interaction.isStringSelectMenu()) {
      if (customId.startsWith("jtc_sel_bitrate_")) {
        const chId = customId.slice("jtc_sel_bitrate_".length);
        const found = getRoomByIdForInteraction(guild, chId, member);
        if (!found.ok) return interaction.update({ content: found.message, components: [] });
        const res = await setRoomBitrate(guild, found.channel, found.room, interaction.values[0], member.id);
        return interaction.update({ content: res.message, components: [] });
      }

      if (customId.startsWith("jtc_sel_kick_")) {
        const chId = customId.slice("jtc_sel_kick_".length);
        const found = getRoomByIdForInteraction(guild, chId, member);
        if (!found.ok) return interaction.update({ content: found.message, components: [] });
        const target = await guild.members.fetch(interaction.values[0]).catch(() => null);
        const res = await kickFromRoom(guild, found.channel, found.room, target);
        return interaction.update({ content: res.message, components: [] });
      }

      if (customId.startsWith("jtc_sel_transfer_")) {
        const chId = customId.slice("jtc_sel_transfer_".length);
        const found = getRoomByIdForInteraction(guild, chId, member);
        if (!found.ok) return interaction.update({ content: found.message, components: [] });
        const target = await guild.members.fetch(interaction.values[0]).catch(() => null);
        const res = await transferRoomOwnership(guild, found.channel, found.room, target);
        return interaction.update({ content: res.message, components: [] });
      }
      return;
    }

    // 4) Butonlar
    if (!interaction.isButton()) return;

    if (customId === "jtc_reset_prefs") {
      const res = resetUserPrefs(guild.id, member.id);
      return interaction.reply({ content: res.message, ephemeral: true });
    }

    if (customId.startsWith("jtc_del_")) {
      const chId = customId.slice("jtc_del_".length);
      const found = getRoomByIdForInteraction(guild, chId, member);
      if (!found.ok) return interaction.reply({ content: found.message, ephemeral: true });
      const res = await deleteRoom(guild, found.channel);
      return interaction.reply({ content: res.message, ephemeral: true }).catch(() => {});
    }

    if (customId === "jtc_info") {
      const found = resolveMemberRoom(guild, member, { requireManage: false });
      if (!found.ok) return interaction.reply({ content: found.message, ephemeral: true });
      return interaction.reply(buildRoomInfoPayload(guild, member, found.channel, found.room));
    }

    if (customId === "jtc_owner") {
      const found = resolveMemberRoom(guild, member, { requireManage: false });
      if (!found.ok) return interaction.reply({ content: found.message, ephemeral: true });

      const { channel, room } = found;
      const isManager = canManageRoom(member, guild, room);
      const ownerInRoom = channel.members.has(room.ownerId);

      // Sahip odada değilse ve tıklayan sahip değilse doğrudan sahiplen
      if (!ownerInRoom && member.id !== room.ownerId && member.voice?.channelId === channel.id) {
        const res = await claimRoom(guild, channel, room, member);
        return interaction.reply({ content: res.message, ephemeral: true });
      }

      if (!isManager) {
        return interaction.reply({
          content: `Oda sahibi (<@${room.ownerId}>) şu anda odada. Sahiplenmek için odadan ayrılmasını beklemelisin.`,
          ephemeral: true,
        });
      }

      const candidates = [...channel.members.values()]
        .filter((m) => !m.user?.bot && m.id !== room.ownerId)
        .slice(0, 25);

      if (!candidates.length) {
        return interaction.reply({
          content: "Sahipliği devredecek başka bir üye odada bulunmuyor.",
          ephemeral: true,
        });
      }

      const menu = new StringSelectMenuBuilder()
        .setCustomId(`jtc_sel_transfer_${channel.id}`)
        .setPlaceholder("Yeni oda sahibini seç")
        .addOptions(
          candidates.map((m) => ({
            label: (m.displayName || m.user.username).slice(0, 100),
            value: m.id,
            description: m.user.tag.slice(0, 100),
          }))
        );

      return interaction.reply({
        content: "Oda sahipliğini devretmek istediğin üyeyi seç:",
        components: [new ActionRowBuilder().addComponents(menu)],
        ephemeral: true,
      });
    }

    // Kalan tüm butonlar oda sahibi veya kanal yöneticisi yetkisi ister
    const found = resolveMemberRoom(guild, member, { requireManage: true });
    if (!found.ok) return interaction.reply({ content: found.message, ephemeral: true });
    const { channel, room } = found;

    if (customId === "jtc_lock") {
      const res = await setRoomLock(guild, channel, room, !room.locked, member.id);
      return interaction.reply({ content: res.message, ephemeral: true });
    }

    if (customId === "jtc_hide") {
      const res = await setRoomHide(guild, channel, room, !room.hidden, member.id);
      return interaction.reply({ content: res.message, ephemeral: true });
    }

    if (customId === "jtc_rename") {
      const modal = new ModalBuilder()
        .setCustomId(`jtc_modal_rename_${channel.id}`)
        .setTitle("Oda Adını Değiştir")
        .addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId("jtc_name_input")
              .setLabel("Yeni oda adı (2-90 karakter)")
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
              .setMinLength(2)
              .setMaxLength(90)
              .setValue(channel.name.slice(0, 90))
          )
        );
      return interaction.showModal(modal);
    }

    if (customId === "jtc_limit") {
      const modal = new ModalBuilder()
        .setCustomId(`jtc_modal_limit_${channel.id}`)
        .setTitle("Kişi Limitini Ayarla")
        .addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId("jtc_limit_input")
              .setLabel("Limit (0 = sınırsız, 1-99)")
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
              .setMaxLength(2)
              .setValue(String(channel.userLimit || 0))
          )
        );
      return interaction.showModal(modal);
    }

    if (customId === "jtc_bitrate") {
      const maxKbps = getMaxKbps(guild);
      const allowed = BITRATE_CHOICES.filter((b) => b <= maxKbps);
      const choices = allowed.length ? allowed : [maxKbps];

      const menu = new StringSelectMenuBuilder()
        .setCustomId(`jtc_sel_bitrate_${channel.id}`)
        .setPlaceholder(`Ses kalitesi seç (maks ${maxKbps} kbps)`)
        .addOptions(
          choices.map((kbps) => ({
            label: `${kbps} kbps`,
            value: String(kbps),
            description: kbps === Math.round((channel.bitrate || 64000) / 1000) ? "Şu an seçili" : "Ses kalitesini uygula",
          }))
        );

      return interaction.reply({
        content: `Oda ses kalitesini seç (sunucu limiti: **${maxKbps} kbps**):`,
        components: [new ActionRowBuilder().addComponents(menu)],
        ephemeral: true,
      });
    }

    if (customId === "jtc_permit") {
      const menu = new UserSelectMenuBuilder()
        .setCustomId(`jtc_sel_permit_${channel.id}`)
        .setPlaceholder("İzin verilecek / kaldırılacak üyeyi seç")
        .setMinValues(1)
        .setMaxValues(1);

      return interaction.reply({
        content: "İzin durumunu değiştirmek istediğin üyeyi seç (tekrar seçersen izni kaldırır):",
        components: [new ActionRowBuilder().addComponents(menu)],
        ephemeral: true,
      });
    }

    if (customId === "jtc_block") {
      const menu = new UserSelectMenuBuilder()
        .setCustomId(`jtc_sel_block_${channel.id}`)
        .setPlaceholder("Engellenecek / engeli kalkacak üyeyi seç")
        .setMinValues(1)
        .setMaxValues(1);

      return interaction.reply({
        content: "Engellemek istediğin üyeyi seç (zaten engelliyse engelini kaldırır):",
        components: [new ActionRowBuilder().addComponents(menu)],
        ephemeral: true,
      });
    }

    if (customId === "jtc_kick") {
      const targets = [...channel.members.values()]
        .filter((m) => !m.user?.bot && !isProtectedTarget(m, guild, room))
        .slice(0, 25);

      if (!targets.length) {
        return interaction.reply({
          content: "Odada çıkarabileceğin başka bir üye bulunmuyor.",
          ephemeral: true,
        });
      }

      const menu = new StringSelectMenuBuilder()
        .setCustomId(`jtc_sel_kick_${channel.id}`)
        .setPlaceholder("Odadan çıkarılacak üyeyi seç")
        .addOptions(
          targets.map((m) => ({
            label: (m.displayName || m.user.username).slice(0, 100),
            value: m.id,
            description: m.user.tag.slice(0, 100),
          }))
        );

      return interaction.reply({
        content: "Odadan bağlantısını kesmek istediğin üyeyi seç:",
        components: [new ActionRowBuilder().addComponents(menu)],
        ephemeral: true,
      });
    }
  } catch (err) {
    console.error("[JTC interaction]", err);
    const payload = { content: `❌ İşlem sırasında hata oluştu: ${err.message}`, ephemeral: true };
    if (interaction.deferred || interaction.replied) {
      return interaction.followUp(payload).catch(() => {});
    }
    return interaction.reply(payload).catch(() => {});
  }
}

// ---------------- EVENT KAYDI ----------------

function registerTempVoice(client) {
  client.on("voiceStateUpdate", async (oldState, newState) => {
    try {
      const guild = newState.guild || oldState.guild;
      if (!guild) return;

      if (oldState.channelId && oldState.channelId !== newState.channelId) {
        await handleVoiceLeave(guild, oldState.channelId, oldState.id);
      }

      if (newState.channelId && newState.channelId !== oldState.channelId) {
        const cfg = getConfig(guild.id);
        if (cfg?.enabled && newState.channelId === cfg.lobbyChannelId) {
          const member = newState.member;
          if (member && !member.user?.bot) {
            await createTempRoomForMember(guild, member, cfg);
          }
        }
      }
    } catch (err) {
      console.error("[JTC voiceStateUpdate]", err);
    }
  });

  client.on("channelDelete", (channel) => {
    const guildId = channel.guild?.id;
    if (!guildId) return;
    const rooms = getRooms(guildId);
    if (rooms[channel.id]) {
      delete rooms[channel.id];
      saveRooms(guildId, rooms);
      markTransient(channel.id);
    }
  });

  client.on("interactionCreate", handleTempVoiceInteraction);

  client.once("ready", () => {
    cleanupOrphanRoomsOnReady(client).catch((err) =>
      console.error("[JTC ready cleanup]", err)
    );
  });
}

module.exports = {
  CONFIG_KEY,
  ROOMS_KEY,
  getConfig,
  saveConfig,
  getRooms,
  getUserPrefs,
  resetUserPrefs,
  isTempVoiceChannel,
  formatRoomName,
  buildControlPanelEmbed,
  buildControlPanelRows,
  setupTempVoice,
  teardownTempVoice,
  resolveMemberRoom,
  setRoomLock,
  setRoomHide,
  renameRoom,
  setRoomLimit,
  setRoomBitrate,
  permitMember,
  blockMember,
  kickFromRoom,
  claimRoom,
  transferRoomOwnership,
  deleteRoom,
  buildRoomInfoPayload,
  registerTempVoice,
};
