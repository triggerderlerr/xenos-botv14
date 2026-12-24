const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  PermissionsBitField,
} = require("discord.js");
const db = require("../database/kv");
const messages = require("../constants/messages");

const STAFF_BUTTONS = new Set([
  "yedek_al",
  "beklemede",
  "ilgileniliyor",
  "resolved",
  "close_ticket",
]);

function hasTicketStaffPerm(member, guild, staffRoleId) {
  if (!member) return false;
  if (member.id === guild.ownerId) return true;
  if (member.permissions.has(PermissionsBitField.Flags.Administrator)) return true;
  return Boolean(staffRoleId && member.roles.cache.has(staffRoleId));
}

function safeChannelSlug(username) {
  const clean = String(username || "uye")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 20);
  return clean || "uye";
}

async function buildTranscript(channel) {
  const fetched = await channel.messages.fetch({ limit: 100 });
  const userMessages = [...fetched.values()]
    .filter((msg) => !msg.author?.bot)
    .reverse();

  if (!userMessages.length) return null;

  const text = userMessages
    .map((msg) => {
      const date = new Date(msg.createdTimestamp).toLocaleString("tr-TR");
      const attachments = msg.attachments.size
        ? `\nEkler: ${msg.attachments.map((a) => a.url).join(", ")}`
        : "";
      return `[${date}] ${msg.author.username}: ${msg.content || "(boş)"}${attachments}`;
    })
    .join("\n\n");

  return Buffer.from(`Ticket geçmişi — #${channel.name}\n\n${text}`, "utf-8");
}

function ticketActionRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("yedek_al").setLabel("Yedek Al").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("beklemede").setLabel("Askıya Al").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ilgileniliyor").setLabel("İlgileniliyor").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("resolved").setLabel("Çözüldü").setStyle(ButtonStyle.Success)
  );
}

function registerTicketHandler(client) {
  client.on("interactionCreate", async (interaction) => {
    if (!interaction.isButton() || !interaction.guild) return;

    const { customId, guild, member, channel } = interaction;
    if (customId !== "destekbuton" && !STAFF_BUTTONS.has(customId)) return;

    const sistem = db.get(`desteksistem_${guild.id}`);
    const staffRoleId = sistem?.rol;

    if (STAFF_BUTTONS.has(customId) && !hasTicketStaffPerm(member, guild, staffRoleId)) {
      return interaction.reply({
        content: messages.ERRORS.MISSING_PERMISSIONS,
        ephemeral: true,
      });
    }

    if (customId === "destekbuton") {
      if (!sistem?.rol || !sistem?.kanal || !sistem?.kategori) {
        return interaction.reply({
          content: "Destek sistemi ayarlanmamış. Bir yetkili `/destek-ayarla` ile kurmalı.",
          ephemeral: true,
        });
      }

      const category = guild.channels.cache.get(sistem.kategori);
      if (!category) {
        return interaction.reply({
          content: "Destek kategorisi bulunamadı (silinmiş olabilir).",
          ephemeral: true,
        });
      }

      // Kullanıcının zaten açık bir ticket'ı var mı?
      const topicTag = `ticket:${interaction.user.id}`;
      const existing = guild.channels.cache.find(
        (ch) => ch.parentId === category.id && ch.topic === topicTag
      );
      if (existing) {
        return interaction.reply({
          content: `Zaten açık bir destek talebin var: ${existing}`,
          ephemeral: true,
        });
      }

      try {
        const slug = safeChannelSlug(interaction.user.username);
        const ticketChannel = await guild.channels.create({
          name: `ticket-${slug}`,
          type: ChannelType.GuildText,
          parent: category.id,
          topic: topicTag,
          permissionOverwrites: [
            {
              id: guild.id,
              deny: [PermissionsBitField.Flags.ViewChannel],
            },
            {
              id: client.user.id,
              allow: [
                PermissionsBitField.Flags.ViewChannel,
                PermissionsBitField.Flags.SendMessages,
                PermissionsBitField.Flags.ManageMessages,
                PermissionsBitField.Flags.ManageChannels,
              ],
            },
            {
              id: interaction.user.id,
              allow: [
                PermissionsBitField.Flags.ViewChannel,
                PermissionsBitField.Flags.SendMessages,
                PermissionsBitField.Flags.ReadMessageHistory,
              ],
            },
            {
              id: sistem.rol,
              allow: [
                PermissionsBitField.Flags.ViewChannel,
                PermissionsBitField.Flags.SendMessages,
                PermissionsBitField.Flags.ReadMessageHistory,
                PermissionsBitField.Flags.ManageMessages,
              ],
            },
          ],
        });

        const embed = new EmbedBuilder()
          .setColor("#2B2D31")
          .setAuthor({
            name: "Destek Talebi",
            iconURL: guild.iconURL({ dynamic: true }) || undefined,
          })
          .setDescription(
            `${interaction.user}, talebin oluşturuldu. Lütfen konuyu kısaca yaz ve bir yetkilinin dönüşünü bekle.`
          )
          .addFields(
            { name: "Durum", value: "Beklemede", inline: true },
            { name: "Yetkili", value: "—", inline: true }
          )
          .setTimestamp();

        await ticketChannel.send({
          embeds: [embed],
          components: [ticketActionRow()],
        });

        return interaction.reply({
          content: `Destek talebin açıldı: ${ticketChannel}`,
          ephemeral: true,
        });
      } catch (err) {
        console.error("[ticket create]", err.message);
        return interaction.reply({
          content: "Ticket oluşturulurken bir hata oluştu.",
          ephemeral: true,
        });
      }
    }

    if (customId === "yedek_al") {
      try {
        const file = await buildTranscript(channel);
        if (!file) {
          return interaction.reply({
            content: "Ticket'ta kaydedilecek mesaj yok.",
            ephemeral: true,
          });
        }
        await interaction.user.send({
          content: `Ticket geçmiş kaydı: **#${channel.name}**`,
          files: [{ attachment: file, name: `destek_${channel.id}.txt` }],
        });
        return interaction.reply({
          content: "Ticket geçmişi DM olarak gönderildi.",
          ephemeral: true,
        });
      } catch (err) {
        console.error("[ticket backup]", err.message);
        return interaction.reply({
          content: "DM gönderilemedi (DM'lerin kapalı olabilir).",
          ephemeral: true,
        });
      }
    }

    if (customId === "ilgileniliyor" || customId === "beklemede") {
      const label = customId === "ilgileniliyor" ? "İlgileniliyor" : "Askıda";
      try {
        const current = interaction.message.embeds[0];
        if (!current) return interaction.deferUpdate();
        const updated = EmbedBuilder.from(current).setFields(
          { name: "Durum", value: label, inline: true },
          { name: "Yetkili", value: `<@${interaction.user.id}>`, inline: true }
        );
        await interaction.message.edit({ embeds: [updated] });
        return interaction.reply({
          content: `Durum **${label}** olarak güncellendi.`,
          ephemeral: true,
        });
      } catch (err) {
        console.error("[ticket status]", err.message);
        return interaction.reply({ content: "Durum güncellenemedi.", ephemeral: true });
      }
    }

    if (customId === "resolved") {
      try {
        const statKey = `handledTickets_${guild.id}_${member.id}`;
        db.set(statKey, (db.get(statKey) || 0) + 1);

        const current = interaction.message.embeds[0];
        const updated = current
          ? EmbedBuilder.from(current).setFields(
              { name: "Durum", value: "Çözüldü", inline: true },
              { name: "Yetkili", value: `<@${member.id}>`, inline: true }
            )
          : null;

        const closeRow = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("close_ticket")
            .setLabel("Kapat")
            .setStyle(ButtonStyle.Danger)
        );

        await interaction.message.edit({
          ...(updated ? { embeds: [updated] } : {}),
          components: [closeRow],
        });

        await channel.send(`Bu talep <@${member.id}> tarafından çözüldü olarak işaretlendi.`).catch(() => {});

        const logChannelId = db.get(`logchanneldestekgecmisi_${guild.id}`);
        const logChannel = logChannelId ? guild.channels.cache.get(logChannelId) : null;
        if (logChannel?.send) {
          const file = await buildTranscript(channel);
          if (file) {
            await logChannel
              .send({
                content: `Destek geçmişi: **#${channel.name}** — Çözen: ${interaction.user.tag}`,
                files: [{ attachment: file, name: `destek_${channel.id}.txt` }],
              })
              .catch(() => {});
          }
        }

        return interaction.reply({
          content: "Talep çözüldü olarak işaretlendi.",
          ephemeral: true,
        });
      } catch (err) {
        console.error("[ticket resolve]", err.message);
        return interaction.reply({ content: "Bir hata oluştu.", ephemeral: true });
      }
    }

    if (customId === "close_ticket") {
      try {
        db.delete(`resolvedStatus_${channel.id}`);
        await channel.delete();
      } catch (err) {
        console.error("[ticket close]", err.message);
        return interaction.reply({
          content: "Kanal kapatılırken bir hata oluştu.",
          ephemeral: true,
        });
      }
    }
  });
}

module.exports = { registerTicketHandler };
