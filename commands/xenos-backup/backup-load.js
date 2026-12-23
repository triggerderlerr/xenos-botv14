const { ChannelType, OverwriteType, PermissionsBitField } = require("discord.js");
const fs = require("fs").promises;
const { getSafeBackupPath, handleBackupAutocomplete } = require("../../utils/helpers/backup");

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
      // Skip malformed overwrite entry
    }
  }
  return result;
}

module.exports = {
  name: "backup-load",
  description: "Sunucu yedeğini geri yükler!",
  type: 1,
  options: [
    {
      name: "backup_id",
      description: "Yüklenecek yedeği seçin",
      type: 3,
      required: true,
      autocomplete: true,
    },
  ],

  autocomplete: async (client, interaction) => handleBackupAutocomplete(interaction),

  run: async (client, interaction) => {
    if (interaction.user.id !== interaction.guild.ownerId) {
      return interaction.reply({
        content: "❌ Bu komutu kullanabilmek için sunucu sahibi olmalısın.",
        ephemeral: true,
      });
    }

    const backupId = (interaction.options.getString("backup_id") || "").trim();
    const backupPath = getSafeBackupPath(interaction.user.id, backupId);
    if (!backupPath) {
      return interaction.reply({
        content: "❌ Geçersiz yedek ID'si.",
        ephemeral: true,
      });
    }

    await interaction.deferReply({ ephemeral: true });

    let backupData;
    try {
      const raw = await fs.readFile(backupPath, "utf8");
      backupData = JSON.parse(raw);
    } catch {
      return interaction.editReply("❌ Belirtilen ID'ye ait geçerli bir yedek bulunamadı!").catch(() => {});
    }

    if (!backupData || !backupData.server) {
      return interaction.editReply("❌ Yedek dosyası bozuk veya eksik!").catch(() => {});
    }

    const guild = interaction.guild;
    const summary = { rolesCreated: 0, rolesFailed: 0, channelsCreated: 0, channelsFailed: 0 };

    try {
      const botMember = await guild.members.fetch(client.user.id);
      const botRole = botMember.roles.highest;

      // Ön kontrol 1: Botun gerekli yetkilere sahip olduğundan emin ol
      const requiredPerms = [
        PermissionsBitField.Flags.ManageRoles,
        PermissionsBitField.Flags.ManageChannels,
        PermissionsBitField.Flags.ManageGuild,
      ];
      if (!botMember.permissions.has(PermissionsBitField.Flags.Administrator) && !botMember.permissions.has(requiredPerms)) {
        return interaction.editReply(
          "❌ Yedek yüklemeye başlamadan önce botun **Rolleri Yönet**, **Kanalları Yönet** ve **Sunucuyu Yönet** yetkilerine (veya **Yönetici**) sahip olması gerekir."
        ).catch(() => {});
      }

      // Ön kontrol 2: Botun rolü kaldıracağı/düzenleyeceği tüm rollerin en üstünde olmalı
      // (Sadece sunucu sahibinde bulunan rol genelde 1. sırada olduğu için muaf tutulur)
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
        const preview = blockingRoles.slice(0, 15).map((r) => `• \`${r.name}\``).join("\n");
        const more = blockingRoles.length > 15 ? `\n...ve **${blockingRoles.length - 15}** rol daha` : "";
        return interaction.editReply(
          `❌ **İşlem başlatılmadı!** Botun rolü (\`${botRole.name}\`), düzenleyeceği/kaldıracağı şu rollerin **en üstünde değil**:\n${preview}${more}\n\nLütfen Sunucu Ayarları → Roller bölümünden botun rolünü bu rollerin **en üstüne** taşıyıp tekrar deneyin.\n*(Sadece sunucu sahibinde bulunan rol bu kontrolden muaftır.)*`
        ).catch(() => {});
      }

      await interaction.editReply(`⏳ Yedek (\`${backupId}\`) yükleniyor... İşlem bitince DM üzerinden bilgi verilecek.`).catch(() => {});

      // Mevcut rolleri temizle (@everyone, yönetilen, botun kendi rolü ve üstündeki roller hariç)
      for (const role of currentRoles.values()) {
        if (role.id === guild.id || role.id === botRole.id || role.managed || role.position >= botRole.position || isOwnerOnlyRole(role)) {
          continue;
        }
        await role.delete().catch((err) => console.warn(`[backup-load] Rol silinemedi (${role.name}):`, err.message));
      }

      // Mevcut kanalları temizle
      const currentChannels = await guild.channels.fetch();
      for (const channel of currentChannels.values()) {
        await channel.delete().catch((err) => console.warn(`[backup-load] Kanal silinemedi (${channel.name}):`, err.message));
      }

      // Sunucu ayarlarını tek tek güvenli şekilde geri yükle
      if (backupData.server.name) {
        await guild.setName(backupData.server.name).catch((err) => console.warn("[backup-load] setName:", err.message));
      }
      if (backupData.server.icon) {
        await guild.setIcon(backupData.server.icon).catch((err) => console.warn("[backup-load] setIcon:", err.message));
      }
      if (backupData.server.verificationLevel != null) {
        await guild.setVerificationLevel(backupData.server.verificationLevel).catch((err) => console.warn("[backup-load] setVerificationLevel:", err.message));
      }
      if (backupData.server.defaultMessageNotifications != null) {
        await guild.setDefaultMessageNotifications(backupData.server.defaultMessageNotifications).catch((err) => console.warn("[backup-load] setDefaultMessageNotifications:", err.message));
      }

      // Discord her yeni rolü pozisyon 1'e ekleyip öncekileri yukarı ittiği için
      // en yüksek rolden en düşük role doğru oluştur (böylece Owner en üstte kalır)
      const createdRolesByName = {};
      const createdRolesById = {};
      const roleList = Array.isArray(backupData.roles)
        ? [...backupData.roles].filter((r) => r && r.name && r.name !== "@everyone").sort((a, b) => (b.position ?? 0) - (a.position ?? 0))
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
          console.warn(`[backup-load] Rol oluşturulamadı (${roleData.name}):`, err.message);
        }
      }

      const validChannels = Array.isArray(backupData.channels) ? backupData.channels.filter((c) => c && c.name && c.type != null) : [];
      const maxBitrate = guild.maximumBitrate || 96000;

      // 1) Kategorileri oluştur (izinleriyle birlikte)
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
          console.warn(`[backup-load] Kategori oluşturulamadı (${catData.name}):`, err.message);
        }
      }

      // 2) Diğer kanalları oluştur (sadece kanal türüne uygun özelliklerle)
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

          // Kayıtlı mesajlar varsa (duyuru, bilgi, notlar vb.) geçici webhook ile geri yükle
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
              if (webhook) {
                await webhook.delete().catch(() => {});
              }
            }
          }
        } catch (err) {
          summary.channelsFailed++;
          console.warn(`[backup-load] Kanal oluşturulamadı (${chData.name}):`, err.message);
        }
      }

      const msg =
        `✅ Yedek başarıyla yüklendi! Yedek ID: \`${backupId}\`\n` +
        `• Roller: **${summary.rolesCreated}** oluşturuldu` + (summary.rolesFailed ? ` (${summary.rolesFailed} atlandı)` : "") + `\n` +
        `• Kanallar: **${summary.channelsCreated}** oluşturuldu` + (summary.channelsFailed ? ` (${summary.channelsFailed} atlandı)` : "") +
        (summary.messagesRestored ? `\n• Mesajlar: **${summary.messagesRestored}** mesaj geri yüklendi` : "");

      const owner = await guild.fetchOwner();
      await owner.send(msg).catch(() => {
        console.log("[backup-load] Owner DM kapalı:", msg);
      });
    } catch (error) {
      console.error("[backup-load]", error);
      const owner = await guild.fetchOwner().catch(() => null);
      if (owner) {
        await owner.send(`❌ Yedek yüklenirken hata oluştu (\`${backupId}\`): ${error.message}`).catch(() => {});
      }
    }
  },
};
