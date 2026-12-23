const { PermissionsBitField, EmbedBuilder, OverwriteType, ChannelType } = require("discord.js");
const fs = require("fs").promises;
const path = require("path");
const { getUserBackupsDir } = require("../../utils/helpers/backup");

const MESSAGE_CHANNEL_TYPES = new Set([ChannelType.GuildText, ChannelType.GuildAnnouncement]);

module.exports = {
  name: "backup-create",
  description: "Sunucunun yedeğini oluşturur!",
  type: 1,
  options: [
    {
      name: "isim",
      description: "Yedeğe verilecek isim",
      type: 3,
      required: false,
    },
    {
      name: "mesaj_sayisi",
      description: "Her metin/duyuru kanalından yedeklenecek son mesaj sayısı (0-100, varsayılan 0)",
      type: 4, // INTEGER
      required: false,
      min_value: 0,
      max_value: 100,
    },
  ],

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return interaction.reply({
        content: "❌ Bu komutu kullanmak için Yönetici yetkisine sahip olmalısın!",
        ephemeral: true,
      });
    }

    const backupsDir = getUserBackupsDir(interaction.user.id);
    if (!backupsDir) {
      return interaction.reply({ content: "❌ Geçersiz kullanıcı ID.", ephemeral: true });
    }

    try {
      const guild = interaction.guild;
      const backupName = (interaction.options.getString("isim") || `Yedek-${Date.now()}`).slice(0, 80);
      const messageLimit = Math.min(100, Math.max(0, interaction.options.getInteger("mesaj_sayisi") || 0));

      const makeEmbed = (color, title, roleState, channelState, extraFields = []) =>
        new EmbedBuilder()
          .setColor(color)
          .setTitle(title)
          .setDescription(`Yedek İsmi: \`${backupName}\``)
          .addFields(
            ...extraFields,
            { name: "Sunucu Bilgileri", value: "✅ Tamamlandı", inline: true },
            { name: "Roller", value: roleState, inline: true },
            { name: "Kanallar", value: channelState, inline: true }
          );

      const progressMessage = await interaction.reply({
        embeds: [makeEmbed("#0099ff", "🔄 Yedekleme İşlemi Başlatılıyor", "⏳ Bekliyor...", "⏳ Bekliyor...")],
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
      };

      // Güncel roller (Collection.values() kullanılmalı; aksi halde [id, role] tuple döner!)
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

      await progressMessage
        .edit({ embeds: [makeEmbed("#0099ff", "🔄 Yedekleme Devam Ediyor", `✅ Tamamlandı (${backupData.roles.length})`, "⏳ Bekliyor...")] })
        .catch(() => {});

      // Güncel kanallar (thread'ler hariç; Collection.values() kullanılmalı!)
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
              console.warn(`[backup-create] Mesajlar alınamadı (${channel.name}):`, err.message);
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

      await fs.mkdir(backupsDir, { recursive: true });
      const backupId = `${Date.now()}`;
      const backupPath = path.join(backupsDir, `${backupId}.json`);
      await fs.writeFile(backupPath, JSON.stringify(backupData, null, 2), "utf8");

      const extra = [{ name: "Yedek ID", value: `\`${backupId}\``, inline: false }];
      if (messageLimit > 0) {
        extra.push({ name: "Mesajlar", value: `✅ ${totalMessages} mesaj`, inline: true });
      }

      const completeEmbed = makeEmbed(
        "#00ff00",
        "✅ Yedekleme İşlemi Tamamlandı",
        `✅ Tamamlandı (${backupData.roles.length})`,
        `✅ Tamamlandı (${backupData.channels.length})`,
        extra
      );

      return progressMessage.edit({ embeds: [completeEmbed] }).catch(() => {});
    } catch (error) {
      console.error("[backup-create]", error);
      const payload = { content: "❌ Yedek oluşturulurken bir hata meydana geldi!", ephemeral: true };
      if (interaction.replied || interaction.deferred) {
        return interaction.followUp(payload).catch(() => {});
      }
      return interaction.reply(payload).catch(() => {});
    }
  },
};
