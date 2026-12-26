const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  OverwriteType,
  PermissionsBitField,
} = require("discord.js");
const {
  isValidBackupId,
  getBackup,
  saveBackup,
  deleteBackup,
  listBackups,
  handleBackupAutocomplete,
} = require("../../utils/helpers/backup");

const MESSAGE_CHANNEL_TYPES = new Set([ChannelType.GuildText, ChannelType.GuildAnnouncement]);
const VOICE_TYPES = new Set([ChannelType.GuildVoice, ChannelType.GuildStageVoice]);
const TEXT_TYPES = new Set([ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum]);

function resolveOverwrites(list, guild, createdRolesByName, createdRolesById) {
  if (!Array.isArray(list)) return [];
  const result = [];
  for (const ow of list) {
    if (!ow) continue;
    let targetId = null;
    if (ow.isEveryone || ow.roleName === "@everyone" || ow.id === guild.id) {
      targetId = guild.id;
    } else if (ow.type === OverwriteType.Member && ow.id) {
      targetId = ow.id;
    } else if (ow.id && createdRolesById[ow.id]) {
      targetId = createdRolesById[ow.id];
    } else if (ow.roleName && createdRolesByName[ow.roleName]) {
      targetId = createdRolesByName[ow.roleName];
    } else if (ow.roleName) {
      const existing = guild.roles.cache.find((r) => r.name === ow.roleName);
      if (existing) targetId = existing.id;
    }
    if (!targetId) continue;

    try {
      result.push({
        id: targetId,
        type: ow.type === OverwriteType.Member ? OverwriteType.Member : OverwriteType.Role,
        allow: BigInt(ow.allow || "0"),
        deny: BigInt(ow.deny || "0"),
      });
    } catch {
      // Bozuk izin kaydını atla
    }
  }
  return result;
}

module.exports = {
  name: "backup",
  description: "Sunucu yedeği oluşturur, listeler, inceler, yükler veya siler.",
  type: 1,
  options: [
    {
      name: "olustur",
      description: "Sunucunun yedeğini oluşturur.",
      type: 1,
      options: [
        { name: "isim", description: "Yedeğe verilecek isim", type: 3, required: false },
        {
          name: "mesaj_sayisi",
          description: "Her metin/duyuru kanalından yedeklenecek son mesaj sayısı (0-50)",
          type: 4,
          required: false,
          min_value: 0,
          max_value: 50,
        },
      ],
    },
    {
      name: "bilgi",
      description: "Seçilen yedeğin detaylarını gösterir.",
      type: 1,
      options: [
        {
          name: "backup_id",
          description: "Bilgisi gösterilecek yedek",
          type: 3,
          required: true,
          autocomplete: true,
        },
      ],
    },
    {
      name: "liste",
      description: "Mevcut yedekleri listeler.",
      type: 1,
    },
    {
      name: "yukle",
      description: "Seçilen yedeği sunucuya geri yükler (sadece sunucu sahibi).",
      type: 1,
      options: [
        {
          name: "backup_id",
          description: "Yüklenecek yedek",
          type: 3,
          required: true,
          autocomplete: true,
        },
      ],
    },
    {
      name: "sil",
      description: "Seçilen yedeği siler.",
      type: 1,
      options: [
        {
          name: "backup_id",
          description: "Silinecek yedek",
          type: 3,
          required: true,
          autocomplete: true,
        },
      ],
    },
  ],

  autocomplete: async (client, interaction) => handleBackupAutocomplete(interaction),

  run: async (client, interaction) => {
    const sub = interaction.options.getSubcommand();

    if (sub === "yukle") {
      if (interaction.user.id !== interaction.guild.ownerId) {
        return interaction.reply({
          content: "Bu komutu sadece sunucu sahibi kullanabilir.",
          ephemeral: true,
        });
      }
      return runLoad(client, interaction);
    }

    if (!interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return interaction.reply({
        content: "Bu komut için Yönetici yetkisi gerekiyor.",
        ephemeral: true,
      });
    }

    if (sub === "olustur") return runCreate(client, interaction);
    if (sub === "bilgi") return runInfo(interaction);
    if (sub === "liste") return runList(interaction);
    if (sub === "sil") return runDelete(interaction);
  },
};

async function runCreate(client, interaction) {
  try {
    const guild = interaction.guild;
    const backupName = (interaction.options.getString("isim") || `Yedek-${Date.now()}`).slice(0, 80);
    const messageLimit = Math.min(50, Math.max(0, interaction.options.getInteger("mesaj_sayisi") || 0));

    const makeEmbed = (title, roleState, channelState, extraFields = []) =>
      new EmbedBuilder()
        .setColor("#2B2D31")
        .setTitle(title)
        .setDescription(`Yedek ismi: \`${backupName}\``)
        .addFields(
          ...extraFields,
          { name: "Sunucu Bilgileri", value: "Tamamlandı", inline: true },
          { name: "Roller", value: roleState, inline: true },
          { name: "Kanallar", value: channelState, inline: true }
        );

    const progressMessage = await interaction.reply({
      embeds: [makeEmbed("Yedekleme Başlatılıyor", "Bekliyor", "Bekliyor")],
      fetchReply: true,
    });

    const backupData = {
      name: backupName,
      createdAt: Date.now(),
      server: {
        id: guild.id,
        name: guild.name,
        icon: guild.iconURL({ extension: "png", size: 1024 }),
        verificationLevel: guild.verificationLevel,
        defaultMessageNotifications: guild.defaultMessageNotifications,
      },
      roles: [],
      channels: [],
      memberRoles: {},
    };

    const fetchedRoles = await guild.roles.fetch();
    const roles = [...fetchedRoles.values()]
      .filter((role) => role && role.id !== guild.id && !role.managed)
      .sort((a, b) => a.position - b.position);

    for (const role of roles) {
      backupData.roles.push({
        id: role.id,
        name: role.name,
        color: role.color,
        hoisted: Boolean(role.hoist),
        mentionable: Boolean(role.mentionable),
        position: role.position,
        permissions: role.permissions?.bitfield?.toString() || "0",
      });
    }

    const fetchedMembers = await guild.members.fetch().catch(() => guild.members.cache);
    const savedRoleIds = new Set(backupData.roles.map((r) => r.id));
    let memberRoleCount = 0;
    for (const member of fetchedMembers.values()) {
      if (!member || member.user?.bot) continue;
      const mRoles = [...member.roles.cache.keys()].filter((id) => savedRoleIds.has(id));
      if (mRoles.length > 0) {
        backupData.memberRoles[member.id] = mRoles;
        memberRoleCount++;
      }
    }

    await progressMessage
      .edit({ embeds: [makeEmbed("Yedekleme Devam Ediyor", `Tamamlandı (${backupData.roles.length} rol, ${memberRoleCount} üye)`, "Bekliyor")] })
      .catch(() => {});

    const fetchedChannels = await guild.channels.fetch();
    const channels = [...fetchedChannels.values()]
      .filter((ch) => ch && (typeof ch.isThread !== "function" || !ch.isThread()))
      .sort((a, b) => (a.rawPosition ?? a.position ?? 0) - (b.rawPosition ?? b.position ?? 0));

    const botMember = messageLimit > 0 ? await guild.members.fetch(client.user.id).catch(() => null) : null;
    let totalMessages = 0;

    for (const channel of channels) {
      const overwrites = [];
      if (channel.permissionOverwrites?.cache) {
        for (const ow of channel.permissionOverwrites.cache.values()) {
          const isEveryone = ow.id === guild.id;
          const roleObj = !isEveryone && ow.type === OverwriteType.Role ? fetchedRoles.get(ow.id) : null;
          overwrites.push({
            id: ow.id,
            type: ow.type,
            isEveryone,
            roleName: roleObj ? roleObj.name : null,
            allow: ow.allow?.bitfield?.toString() || "0",
            deny: ow.deny?.bitfield?.toString() || "0",
          });
        }
      }

      const savedMessages = [];
      if (messageLimit > 0 && MESSAGE_CHANNEL_TYPES.has(channel.type) && channel.messages?.fetch) {
        const perms = botMember ? channel.permissionsFor(botMember) : null;
        const canRead = !perms || perms.has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ReadMessageHistory]);
        if (canRead) {
          try {
            const fetched = await channel.messages.fetch({ limit: messageLimit });
            const ordered = [...fetched.values()].reverse();
            for (const msg of ordered) {
              const content = typeof msg.content === "string" ? msg.content.slice(0, 2000) : "";
              const embeds = Array.isArray(msg.embeds) ? msg.embeds.slice(0, 10).map((e) => (typeof e.toJSON === "function" ? e.toJSON() : e)) : [];
              const attachments = msg.attachments?.size ? [...msg.attachments.values()].map((a) => a.url).filter(Boolean) : [];
              if (!content && embeds.length === 0 && attachments.length === 0) continue;

              savedMessages.push({
                authorName: (msg.member?.displayName || msg.author?.username || "Kullanıcı").slice(0, 80),
                authorAvatar: msg.author?.displayAvatarURL?.({ extension: "png", size: 256 }) || null,
                content,
                embeds,
                attachments,
                pinned: Boolean(msg.pinned),
              });
            }
            totalMessages += savedMessages.length;
          } catch (err) {
            console.warn(`[backup olustur] Mesajlar alınamadı (${channel.name}):`, err.message);
          }
        }
      }

      backupData.channels.push({
        id: channel.id,
        name: channel.name,
        type: channel.type,
        position: channel.rawPosition ?? channel.position ?? 0,
        parentId: channel.parentId || null,
        topic: channel.topic || null,
        nsfw: Boolean(channel.nsfw),
        rateLimitPerUser: Number.isInteger(channel.rateLimitPerUser) ? channel.rateLimitPerUser : 0,
        userLimit: Number.isInteger(channel.userLimit) ? channel.userLimit : null,
        bitrate: Number.isInteger(channel.bitrate) ? channel.bitrate : null,
        permissionOverwrites: overwrites,
        messages: savedMessages,
      });
    }

    const backupId = `${Date.now()}`;
    saveBackup(interaction.user.id, backupId, backupData);

    const extra = [
      { name: "Yedek ID", value: `\`${backupId}\``, inline: false },
      { name: "Üye Rol Kaydı", value: `${memberRoleCount} üye`, inline: true },
    ];
    if (messageLimit > 0) {
      extra.push({ name: "Mesajlar", value: `${totalMessages} mesaj`, inline: true });
    }

    const completeEmbed = makeEmbed(
      "Yedekleme Tamamlandı",
      `Tamamlandı (${backupData.roles.length})`,
      `Tamamlandı (${backupData.channels.length})`,
      extra
    );

    return progressMessage.edit({ embeds: [completeEmbed] }).catch(() => {});
  } catch (error) {
    console.error("[backup olustur]", error);
    const payload = { content: "Yedek oluşturulurken hata oluştu.", ephemeral: true };
    if (interaction.replied || interaction.deferred) {
      return interaction.followUp(payload).catch(() => {});
    }
    return interaction.reply(payload).catch(() => {});
  }
}

function runInfo(interaction) {
  const backupId = (interaction.options.getString("backup_id") || "").trim();
  if (!isValidBackupId(backupId)) {
    return interaction.reply({ content: "Geçersiz yedek ID'si.", ephemeral: true });
  }

  const backupData = getBackup(interaction.user.id, backupId);
  if (!backupData) {
    return interaction.reply({ content: "Belirtilen ID ile yedek bulunamadı.", ephemeral: true });
  }
  if (!backupData.server) {
    return interaction.reply({ content: "Yedek verisindeki sunucu bilgileri eksik.", ephemeral: true });
  }

  const createdTs = Number.isFinite(backupData.createdAt)
    ? `<t:${Math.floor(backupData.createdAt / 1000)}:f>`
    : "Bilinmiyor";
  const totalMessages = Array.isArray(backupData.channels)
    ? backupData.channels.reduce((sum, ch) => sum + (Array.isArray(ch?.messages) ? ch.messages.length : 0), 0)
    : 0;
  const memberRoleCount =
    backupData.memberRoles && typeof backupData.memberRoles === "object"
      ? Object.keys(backupData.memberRoles).length
      : 0;

  const embed = new EmbedBuilder()
    .setColor("#2B2D31")
    .setTitle(`Yedek Bilgisi: ${backupId}`)
    .addFields(
      { name: "Yedek İsmi", value: backupData.name || "İsimsiz", inline: true },
      { name: "Sunucu Adı", value: backupData.server.name || "Bulunamadı", inline: true },
      { name: "Oluşturulma", value: createdTs, inline: true },
      { name: "Doğrulama Seviyesi", value: backupData.server.verificationLevel != null ? String(backupData.server.verificationLevel) : "Bilinmiyor", inline: true },
      { name: "Rol Sayısı", value: String(Array.isArray(backupData.roles) ? backupData.roles.length : 0), inline: true },
      { name: "Üye Rol Kaydı", value: `${memberRoleCount} üye`, inline: true },
      { name: "Kanal Sayısı", value: String(Array.isArray(backupData.channels) ? backupData.channels.length : 0), inline: true },
      { name: "Mesaj Sayısı", value: String(totalMessages), inline: true }
    );

  return interaction.reply({ embeds: [embed] });
}

async function runList(interaction) {
  const items = listBackups(interaction.user.id);
  if (items.length === 0) {
    return interaction.reply({ content: "Hiç yedek yok.", ephemeral: true });
  }

  const backupDescriptions = items.map(({ backupId, data }) => {
    if (!data || !data.server) {
      return `\`${backupId}\` - Eksik veya geçersiz yedek`;
    }
    const totalChannels = Array.isArray(data.channels) ? data.channels.length : 0;
    const totalRoles = Array.isArray(data.roles) ? data.roles.length : 0;
    return `\`/backup yukle backup_id:${backupId}\`\n${data.server.name || "Bulunamadı"} - ${data.name || backupId} (${totalChannels} kanal, ${totalRoles} rol)`;
  });

  const itemsPerPage = 5;
  let currentPage = 0;
  const totalPages = Math.ceil(backupDescriptions.length / itemsPerPage);

  const generateEmbed = (page) => {
    const start = page * itemsPerPage;
    const pageData = backupDescriptions.slice(start, start + itemsPerPage).join("\n\n");
    return new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle("Mevcut Yedekler")
      .setDescription(pageData)
      .setFooter({ text: `${interaction.guild.name}, sayfa ${page + 1}/${totalPages}`, iconURL: interaction.guild.iconURL() || undefined })
      .setTimestamp();
  };

  if (totalPages <= 1) {
    return interaction.reply({ embeds: [generateEmbed(0)], ephemeral: true });
  }

  const buildRow = (page, disabledAll = false) =>
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("back")
        .setLabel("Geri")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabledAll || page === 0),
      new ButtonBuilder()
        .setCustomId("next")
        .setLabel("İleri")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabledAll || page >= totalPages - 1)
    );

  const reply = await interaction.reply({
    embeds: [generateEmbed(currentPage)],
    components: [buildRow(currentPage)],
    fetchReply: true,
    ephemeral: true,
  });

  const collector = reply.createMessageComponentCollector({
    filter: (i) => i.user.id === interaction.user.id,
    time: 60000,
  });

  collector.on("collect", async (i) => {
    if (i.customId === "back" && currentPage > 0) currentPage--;
    else if (i.customId === "next" && currentPage < totalPages - 1) currentPage++;
    await i.update({ embeds: [generateEmbed(currentPage)], components: [buildRow(currentPage)] }).catch(() => {});
  });

  collector.on("end", () => {
    interaction.editReply({ components: [buildRow(currentPage, true)] }).catch(() => {});
  });
}

async function runLoad(client, interaction) {
  const backupId = (interaction.options.getString("backup_id") || "").trim();
  if (!isValidBackupId(backupId)) {
    return interaction.reply({ content: "Geçersiz yedek ID'si.", ephemeral: true });
  }

  await interaction.deferReply({ ephemeral: true });

  const backupData = getBackup(interaction.user.id, backupId);
  if (!backupData) {
    return interaction.editReply("Belirtilen ID ile geçerli bir yedek bulunamadı.").catch(() => {});
  }
  if (!backupData.server) {
    return interaction.editReply("Yedek verisi bozuk veya eksik.").catch(() => {});
  }

  const guild = interaction.guild;
  const summary = { rolesCreated: 0, rolesFailed: 0, channelsCreated: 0, channelsFailed: 0 };

  try {
    const botMember = await guild.members.fetch(client.user.id);
    const botRole = botMember.roles.highest;

    const requiredPerms = [
      PermissionsBitField.Flags.ManageRoles,
      PermissionsBitField.Flags.ManageChannels,
      PermissionsBitField.Flags.ManageGuild,
    ];
    if (!botMember.permissions.has(PermissionsBitField.Flags.Administrator) && !botMember.permissions.has(requiredPerms)) {
      return interaction.editReply(
        "Yedek yüklemek için botun Rolleri Yönet, Kanalları Yönet ve Sunucuyu Yönet yetkilerine (veya Yönetici) sahip olması gerekiyor."
      ).catch(() => {});
    }

    const currentRoles = await guild.roles.fetch();
    const ownerMember = await guild.members.fetch(guild.ownerId).catch(() => null);
    const isOwnerOnlyRole = (role) => {
      if (!ownerMember || !ownerMember.roles.cache.has(role.id)) return false;
      return ![...role.members.keys()].some((id) => id !== guild.ownerId);
    };

    const blockingRoles = [...currentRoles.values()]
      .filter((role) =>
        role &&
        role.id !== guild.id &&
        role.id !== botRole.id &&
        !role.managed &&
        role.position >= botRole.position &&
        !isOwnerOnlyRole(role)
      )
      .sort((a, b) => b.position - a.position);

    if (blockingRoles.length > 0) {
      const preview = blockingRoles.slice(0, 15).map((r) => `- \`${r.name}\``).join("\n");
      const more = blockingRoles.length > 15 ? `\n...ve ${blockingRoles.length - 15} rol daha` : "";
      return interaction.editReply(
        `İşlem başlatılmadı. Botun rolü (\`${botRole.name}\`) şu rollerin üstünde değil:\n${preview}${more}\n\nSunucu Ayarları > Roller kısmından botun rolünü yukarı taşıyıp tekrar dene.`
      ).catch(() => {});
    }

    await interaction.editReply(`Yedek (\`${backupId}\`) yükleniyor. Bitince DM üzerinden bilgi verilecek.`).catch(() => {});

    for (const role of currentRoles.values()) {
      if (role.id === guild.id || role.id === botRole.id || role.managed || role.position >= botRole.position || isOwnerOnlyRole(role)) {
        continue;
      }
      await role.delete().catch((err) => console.warn(`[backup yukle] Rol silinemedi (${role.name}):`, err.message));
    }

    const currentChannels = await guild.channels.fetch();
    for (const channel of currentChannels.values()) {
      await channel.delete().catch((err) => console.warn(`[backup yukle] Kanal silinemedi (${channel.name}):`, err.message));
    }

    if (backupData.server.name) {
      await guild.setName(backupData.server.name).catch((err) => console.warn("[backup yukle] setName:", err.message));
    }
    if (backupData.server.icon) {
      await guild.setIcon(backupData.server.icon).catch((err) => console.warn("[backup yukle] setIcon:", err.message));
    }
    if (backupData.server.verificationLevel != null) {
      await guild.setVerificationLevel(backupData.server.verificationLevel).catch((err) => console.warn("[backup yukle] setVerificationLevel:", err.message));
    }
    if (backupData.server.defaultMessageNotifications != null) {
      await guild.setDefaultMessageNotifications(backupData.server.defaultMessageNotifications).catch((err) => console.warn("[backup yukle] setDefaultMessageNotifications:", err.message));
    }

    const createdRolesByName = {};
    const createdRolesById = {};
    // Discord yeni rolleri position 1'e ekleyip öncekileri yukarı iter; yüksekten düşüğe oluşturmak hiyerarşiyi korur
    const roleList = Array.isArray(backupData.roles)
      ? backupData.roles.filter((r) => r && r.name).sort((a, b) => (b.position ?? 0) - (a.position ?? 0))
      : [];

    for (const roleData of roleList) {
      try {
        const newRole = await guild.roles.create({
          name: roleData.name,
          color: roleData.color ?? undefined,
          hoist: Boolean(roleData.hoisted),
          mentionable: Boolean(roleData.mentionable),
          permissions: BigInt(roleData.permissions || "0"),
        });
        createdRolesByName[roleData.name] = newRole.id;
        if (roleData.id) createdRolesById[roleData.id] = newRole.id;
        summary.rolesCreated++;
      } catch (err) {
        summary.rolesFailed++;
        console.warn(`[backup yukle] Rol oluşturulamadı (${roleData.name}):`, err.message);
      }
    }

    summary.membersRestored = 0;
    summary.membersMissing = 0;
    if (backupData.memberRoles && typeof backupData.memberRoles === "object") {
      const roleNameByOldId = {};
      for (const r of roleList) {
        if (r.id && r.name) roleNameByOldId[r.id] = r.name;
      }
      const currentMembers = await guild.members.fetch().catch(() => guild.members.cache);
      const freshRoles = await guild.roles.fetch().catch(() => guild.roles.cache);

      for (const [memberId, savedIds] of Object.entries(backupData.memberRoles)) {
        if (!Array.isArray(savedIds) || savedIds.length === 0) continue;
        const member = currentMembers.get(memberId);
        if (!member || member.user?.bot) {
          summary.membersMissing++;
          continue;
        }

        const toAdd = [];
        for (const oldId of savedIds) {
          const newId = createdRolesById[oldId] || (roleNameByOldId[oldId] ? createdRolesByName[roleNameByOldId[oldId]] : null);
          if (!newId) continue;
          const role = freshRoles.get(newId);
          if (!role || role.id === guild.id || role.managed || role.position >= botRole.position) continue;
          if (!member.roles.cache.has(role.id)) toAdd.push(role.id);
        }

        if (toAdd.length > 0) {
          const updated = await member.roles.add(toAdd, "Backup restore").then(() => true).catch((err) => {
            console.warn(`[backup yukle] Üye rolleri verilemedi (${memberId}):`, err.message);
            return false;
          });
          if (updated) summary.membersRestored++;
        }
      }
    }

    const validChannels = Array.isArray(backupData.channels) ? backupData.channels.filter((c) => c && c.name && c.type != null) : [];
    const maxBitrate = guild.maximumBitrate || 96000;

    const categoryMap = {};
    const categories = validChannels
      .filter((c) => c.type === ChannelType.GuildCategory)
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

    for (const catData of categories) {
      try {
        const overwrites = resolveOverwrites(catData.permissionOverwrites, guild, createdRolesByName, createdRolesById);
        const category = await guild.channels.create({
          name: catData.name,
          type: ChannelType.GuildCategory,
          position: catData.position ?? 0,
          permissionOverwrites: overwrites,
        });
        if (catData.id) categoryMap[catData.id] = category.id;
        summary.channelsCreated++;
      } catch (err) {
        summary.channelsFailed++;
        console.warn(`[backup yukle] Kategori oluşturulamadı (${catData.name}):`, err.message);
      }
    }

    const nonCategories = validChannels
      .filter((c) => c.type !== ChannelType.GuildCategory)
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

    for (const chData of nonCategories) {
      try {
        const overwrites = resolveOverwrites(chData.permissionOverwrites, guild, createdRolesByName, createdRolesById);
        const options = {
          name: chData.name,
          type: chData.type,
          parent: chData.parentId && categoryMap[chData.parentId] ? categoryMap[chData.parentId] : undefined,
          position: chData.position ?? 0,
          permissionOverwrites: overwrites,
        };

        if (TEXT_TYPES.has(chData.type)) {
          if (chData.topic) options.topic = chData.topic;
          options.nsfw = Boolean(chData.nsfw);
          if (Number.isInteger(chData.rateLimitPerUser) && chData.rateLimitPerUser >= 0) {
            options.rateLimitPerUser = Math.min(21600, chData.rateLimitPerUser);
          }
        } else if (VOICE_TYPES.has(chData.type)) {
          if (Number.isInteger(chData.bitrate) && chData.bitrate >= 8000) {
            options.bitrate = Math.min(chData.bitrate, maxBitrate);
          }
          if (Number.isInteger(chData.userLimit) && chData.userLimit >= 0 && chData.userLimit <= 99) {
            options.userLimit = chData.userLimit;
          }
          options.nsfw = Boolean(chData.nsfw);
        }

        const createdChannel = await guild.channels.create(options);
        summary.channelsCreated++;

        if (Array.isArray(chData.messages) && chData.messages.length > 0 && TEXT_TYPES.has(chData.type)) {
          let webhook = null;
          try {
            webhook = await createdChannel.createWebhook({ name: "Xenos Backup Restore" }).catch(() => null);
            for (const m of chData.messages) {
              if (!m) continue;
              const attachmentText = Array.isArray(m.attachments) && m.attachments.length ? m.attachments.join("\n") : "";
              const baseContent = typeof m.content === "string" ? m.content : "";
              const combined = [baseContent, attachmentText].filter(Boolean).join("\n").slice(0, 2000);
              const embeds = Array.isArray(m.embeds) ? m.embeds.slice(0, 10) : [];
              if (!combined && embeds.length === 0) continue;

              let sent = null;
              if (webhook) {
                sent = await webhook.send({
                  username: (m.authorName || "Kullanıcı").slice(0, 80),
                  avatarURL: m.authorAvatar || undefined,
                  content: combined || undefined,
                  embeds,
                  allowedMentions: { parse: [] },
                }).catch(() => null);
              }
              if (!sent && createdChannel.send) {
                const fallbackContent = combined ? `**${m.authorName || "Kullanıcı"}:** ${combined}`.slice(0, 2000) : undefined;
                sent = await createdChannel.send({
                  content: fallbackContent,
                  embeds,
                  allowedMentions: { parse: [] },
                }).catch(() => null);
              }
              if (sent) {
                summary.messagesRestored = (summary.messagesRestored || 0) + 1;
                if (m.pinned && sent.id && createdChannel.messages?.pin) {
                  await createdChannel.messages.pin(sent.id).catch(() => {});
                }
              }
            }
          } finally {
            if (webhook) await webhook.delete().catch(() => {});
          }
        }
      } catch (err) {
        summary.channelsFailed++;
        console.warn(`[backup yukle] Kanal oluşturulamadı (${chData.name}):`, err.message);
      }
    }

    const msg =
      `Yedek yüklendi. Yedek ID: \`${backupId}\`\n` +
      `Roller: ${summary.rolesCreated} oluşturuldu` + (summary.rolesFailed ? ` (${summary.rolesFailed} atlandı)` : "") + `\n` +
      `Üye rolleri: ${summary.membersRestored} üyeye geri verildi` + (summary.membersMissing ? ` (${summary.membersMissing} üye sunucuda yok/atlandı)` : "") + `\n` +
      `Kanallar: ${summary.channelsCreated} oluşturuldu` + (summary.channelsFailed ? ` (${summary.channelsFailed} atlandı)` : "") +
      (summary.messagesRestored ? `\nMesajlar: ${summary.messagesRestored} mesaj geri yüklendi` : "");

    const owner = await guild.fetchOwner();
    await owner.send(msg).catch(() => {
      console.log("[backup yukle] Owner DM kapalı:", msg);
    });
  } catch (error) {
    console.error("[backup yukle]", error);
    const owner = await guild.fetchOwner().catch(() => null);
    if (owner) {
      await owner.send(`Yedek yüklenirken hata oluştu (\`${backupId}\`): ${error.message}`).catch(() => {});
    }
  }
}

function runDelete(interaction) {
  const backupId = (interaction.options.getString("backup_id") || "").trim();
  if (!isValidBackupId(backupId)) {
    return interaction.reply({ content: "Geçersiz yedek ID'si.", ephemeral: true });
  }
  if (!deleteBackup(interaction.user.id, backupId)) {
    return interaction.reply({ content: "Belirtilen ID ile yedek bulunamadı.", ephemeral: true });
  }
  return interaction.reply({ content: `Yedek silindi: \`${backupId}\`.`, ephemeral: true });
}
