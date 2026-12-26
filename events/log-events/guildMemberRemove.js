const { AuditLogEvent, EmbedBuilder } = require("discord.js");
const db = require("../../utils/database/kv");
const embedBuilder = require("../../utils/helpers/embeds");
const welcomeCard = require("../../utils/helpers/welcomeCard");
const inviteTracker = require("../../utils/helpers/inviteTracker");
const statsChannels = require("../../utils/helpers/statsChannels");

module.exports = async (client, member) => {
  const guildId = member.guild.id;

  await inviteTracker.handleMemberLeaveInvite(member).catch(() => {});

  // 1) Stats sistemi açıksa kanal sayılarını rate-limit güvenli şekilde güncelle
  statsChannels.updateGuildStatsChannels(member.guild);

  // 2) Gelen-Giden bildirim kanalı (logdurum_'dan bağımsız çalışır)
  const joinLeaveId = db.get(`gelenGidenKanal_${guildId}`);
  if (joinLeaveId) {
    const jlChannel = member.guild.channels.cache.get(joinLeaveId);
    if (jlChannel) {
      await welcomeCard.sendJoinLeaveCard(jlChannel, member, "leave");
    }
  }

  // 3) Moderasyon log kanalı
  if (db.get(`logdurum_${guildId}`) !== "açık") return;

  const logchannel = db.get(`logchannels_${guildId}`);
  const kanal = member.guild.channels.cache.get(logchannel);
  if (!kanal) return;

  let kickLog = null;
  try {
    const fetchedLogs = await member.guild.fetchAuditLogs({
      limit: 1,
      type: AuditLogEvent.MemberKick,
    });
    kickLog = fetchedLogs.entries.first() || null;
  } catch {
    // ViewAuditLog izni yoksa normal ayrılma loguna düş
  }

  const isRecentKick =
    kickLog &&
    kickLog.target?.id === member.id &&
    Date.now() - kickLog.createdTimestamp < 15000;

  if (isRecentKick) {
    const kickEmbed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: `${client.user.username} | Sunucudan Atıldı`,
        iconURL: client.user.displayAvatarURL({ dynamic: true, size: 4096 }),
      })
      .setThumbnail(member.user?.displayAvatarURL({ dynamic: true, size: 4096 }) || null)
      .setDescription(`**${member.user?.username || member.id}** sunucudan atıldı`)
      .addFields(
        { name: "Atılan", value: `${member.user?.username || member.id}`, inline: true },
        { name: "Atan", value: `${kickLog.executor?.tag || "Bilinmiyor"}`, inline: true },
        { name: "Zaman", value: `<t:${Math.floor(Date.now() / 1000)}:R>`, inline: true }
      );
    await kanal.send({ embeds: [kickEmbed] }).catch(() => {});
  } else {
    await kanal.send({ embeds: [embedBuilder.guildMR(client, member)] }).catch(() => {});
  }
};