const { EmbedBuilder } = require("discord.js");
const db = require("../../utils/database/kv");
const moment = require("moment");
const embedBuilder = require("../../utils/helpers/embeds");
const register = require("../../utils/register-system");
const welcomeCard = require("../../utils/helpers/welcomeCard");
const security = require("../../utils/helpers/security");
const punishSystem = require("../../utils/helpers/punishSystem");
const inviteTracker = require("../../utils/helpers/inviteTracker");

const STATS_COOLDOWN_MS = 15000;
const statsLastUpdate = new Map();

//======================= KAYIT SİSTEMİ =============================

module.exports = async (client, member, reason) => {
  const guildId = member.guild.id;

  // Anti-raid: saldırı tespit edilirse otorol verilmeden işlem yapılır
  const blockedByRaid = await security.handleAntiRaidOnJoin(client, member).catch(() => false);
  if (blockedByRaid) return;

  await inviteTracker.handleMemberJoinInvite(member).catch(() => {});

  const kayıtknl = db.get(`kayitkanal_${guildId}`);

  // Stats sistemi açıksa kanal sayılarını rate-limit güvenli şekilde güncelle
  if (db.get(`statsdurum_${guildId}`) === "açık") {
    const now = Date.now();
    if (now - (statsLastUpdate.get(guildId) || 0) >= STATS_COOLDOWN_MS) {
      statsLastUpdate.set(guildId, now);
      const toplam = db.get(`statkanal1_${guildId}`) || "";
      const uye = db.get(`statkanal2_${guildId}`) || "";
      const bot = db.get(`statkanal3_${guildId}`) || "";

      if (toplam) member.guild.channels.cache.get(toplam)?.setName(`💜 Toplam ${member.guild.memberCount}`).catch(() => {});
      if (uye) member.guild.channels.cache.get(uye)?.setName(`💜 Üye ${member.guild.members.cache.filter((m) => m.user && !m.user.bot).size}`).catch(() => {});
      if (bot) member.guild.channels.cache.get(bot)?.setName(`🤖 Bot - ${member.guild.members.cache.filter((m) => m.user && m.user.bot).size}`).catch(() => {});
    }
  }

  // Aktif karantina varsa otorol verme, karantina rolünü yeniden uygula
  const isJailed = await punishSystem.reapplyJailIfActive(member).catch(() => false);

  // Otorol: kayıt kanalı ayarlı olmasa da yeni gelen tüm üyelere (botlar dahil) verilir
  const otorolId = db.get(`otorol_${guildId}`);
  if (!isJailed && otorolId && !member.roles.cache.has(otorolId)) {
    member.roles.add(otorolId)
      .then(() => console.log(`[OTOROL] ${member.guild.name} | ${member.user.tag} -> ${otorolId} verildi`))
      .catch((err) => console.error(`[OTOROL ERROR] ${member.guild.name} | ${member.user.tag} -> ${otorolId}:`, err.message));
  }

  if (kayıtknl) {
    const kayıtgif = db.get(`kayıtgif_${guildId}`);
    const nickAktif = db.get(`nickAktif_${guildId}`) !== false;
    const nickSablon = db.get(`nickSablon_${guildId}`) || "Isim | Yaş";

    // Otomatik isim verme açıksa şablona göre nickname ver (yer tutucular: {username}, {tag})
    if (nickAktif) {
      const nick = nickSablon
        .split("{username}").join(member.user.username)
        .split("{tag}").join(member.user.tag);
      try {
        await member.setNickname(nick).catch(() => {});
      } catch {}
    }

    const kurulus = Date.now() - member.user.createdTimestamp;
    const kontrol = kurulus < 30 * 24 * 60 * 60 * 1000 ? "Şüpheli" : "Güvenilir";
    const tarih = moment.utc(member.user.createdAt).format("DD.MM.YYYY");

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({ name: member.guild.name, iconURL: member.guild.iconURL({ dynamic: true }) || client.user.displayAvatarURL() })
      .setDescription(`<@${member.user.id}> sunucuya katıldı.\nKayıt için ses teyit odasına geçebilir veya yetkilileri bekleyebilirsin.`)
      .addFields(
        { name: "Üye", value: `${member.guild.memberCount}`, inline: true },
        { name: "Hesap Tarihi", value: tarih, inline: true },
        { name: "Durum", value: kontrol, inline: true }
      )
      .setTimestamp();
    if (kayıtgif) embed.setImage(`${kayıtgif}`);

    member.guild.channels.cache.get(kayıtknl)?.send({ embeds: [embed], components: [register.welcomeButtons(member.id, guildId, member.guild)] }).catch(() => {});
  }

  //==================== JOIN-LEAVE ============================
  const joinLeaveId = db.get(`gelenGidenKanal_${guildId}`);
  if (joinLeaveId) {
    const jlChannel = member.guild.channels.cache.get(joinLeaveId);
    if (jlChannel) {
      await welcomeCard.sendJoinLeaveCard(jlChannel, member, "join");
    }
  }

  //==================== JOIN LOG ============================
  if (db.get(`logdurum_${guildId}`) === "açık") {
    const logchannel = db.get(`logchannels_${guildId}`);
    const kanal = member.guild.channels.cache.get(logchannel);
    if (kanal) {
      await kanal.send({
        embeds: [embedBuilder.guildMA(client, member, reason)],
      }).catch(() => {});
    }
  }
};
