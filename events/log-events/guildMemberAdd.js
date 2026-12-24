const { EmbedBuilder } = require("discord.js");
const db = require("../../utils/database/kv");
const moment = require('moment');
const embedBuilder = require('../../utils/helpers/embeds');
const register = require('../../utils/register-system');

//======================= KAYIT SİSTEMİ =============================

module.exports = async (client, member, reason) => {
  const kayıtknl = db.get(`kayitkanal_${member.guild.id}`);

  // Stats sistemi açıksa kanal sayılarını güncelle
  if (db.get(`statsdurum_${member.guild.id}`) === 'açık') {
    const toplam = db.get(`statkanal1_${member.guild.id}`) || "";
    const uye = db.get(`statkanal2_${member.guild.id}`) || "";
    const bot = db.get(`statkanal3_${member.guild.id}`) || "";

    if (toplam) member.guild.channels.cache.get(toplam)?.setName(`💜 Toplam ${member.guild.memberCount}`).catch(() => {});
    if (uye) member.guild.channels.cache.get(uye)?.setName(`💜 Üye ${member.guild.members.cache.filter((m) => m.user && !m.user.bot).size}`).catch(() => {});
    if (bot) member.guild.channels.cache.get(bot)?.setName(`🤖 Bot - ${member.guild.members.cache.filter(m => m.user && m.user.bot).size}`).catch(() => {});
  }

  // Otorol: kayıt kanalı ayarlı olmasa da yeni gelen tüm üyelere (botlar dahil) verilir
  const otorolId = db.get(`otorol_${member.guild.id}`);
  if (otorolId && !member.roles.cache.has(otorolId)) {
    member.roles.add(otorolId)
      .then(() => console.log(`[OTOROL] ${member.guild.name} | ${member.user.tag} -> ${otorolId} verildi`))
      .catch((err) => console.error(`[OTOROL ERROR] ${member.guild.name} | ${member.user.tag} -> ${otorolId}:`, err.message));
  }

  if (kayıtknl) {
    const kayıtkanal = db.get(`kayitkanal_${member.guild.id}`);
    const kayıtgif = db.get(`kayıtgif_${member.guild.id}`);
    const nickAktif = db.get(`nickAktif_${member.guild.id}`) !== false;
    const nickSablon = db.get(`nickSablon_${member.guild.id}`) || "Isim | Yaş";

    // Otomatik isim verme açıksa şablona göre nickname ver (yer tutucular: {username}, {tag})
    if (nickAktif) {
      const nick = nickSablon
        .split("{username}").join(member.user.username)
        .split("{tag}").join(member.user.tag);
      try {
        await member.setNickname(nick).catch(() => {});
      } catch {}
    }

    if (!kayıtkanal) return;

    const kurulus = Date.now() - member.user.createdTimestamp;
    const ayyy = moment.duration(kurulus).format("M");
    const kontrol = ayyy < 1 ? "Şüpheli" : "Güvenilir";
    const tarih = moment.utc(member.user.createdAt).format("DD.MM.YYYY");

    const karsilama = db.get(`karsilama_${member.guild.id}`) || {};
    const T = (s) => String(s || "")
      .split("{member}").join(`<@${member.user.id}>`)
      .split("{username}").join(member.user.username)
      .split("{tag}").join(member.user.tag)
      .split("{sunucu}").join(member.guild.name)
      .split("{sayi}").join(member.guild.memberCount)
      .split("{tarih}").join(tarih)
      .split("{kontrol}").join(kontrol);

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({ name: member.guild.name, iconURL: member.guild.iconURL({ dynamic: true }) || client.user.displayAvatarURL() })
      .setDescription(
        karsilama.mesaj
          ? T(karsilama.mesaj)
          : `<@${member.user.id}> sunucuya katıldı.\nKayıt için ses teyit odasına geçebilir veya yetkilileri bekleyebilirsin.`
      )
      .addFields(
        { name: "Üye", value: `${member.guild.memberCount}`, inline: true },
        { name: "Hesap Tarihi", value: tarih, inline: true },
        { name: "Durum", value: kontrol, inline: true }
      )
      .setTimestamp();
    if (karsilama.baslik) embed.setTitle(T(karsilama.baslik));
    if (karsilama.footer) embed.setFooter({ text: T(karsilama.footer) });
    if (kayıtgif) embed.setImage(`${kayıtgif}`);

    member.guild.channels.cache.get(kayıtkanal)?.send({ embeds: [embed], components: [register.welcomeButtons(member.id, member.guild.id, member.guild)] }).catch(() => {});
  }

  //==================== JOIN-LEAVE ============================
  const joinLeaveId = db.get(`gelenGidenKanal_${member.guild.id}`);
  if (joinLeaveId) {
    const jlChannel = member.guild.channels.cache.get(joinLeaveId);
    if (jlChannel) {
      const jlEmbed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setDescription(`📥 <@${member.id}> sunucuya katıldı. (**${member.guild.memberCount}** üye)`)
        .setTimestamp();
      jlChannel.send({ embeds: [jlEmbed] }).catch(() => {});
    }
  }

  //==================== JOIN LOG ============================

  // Log durumu kapalıysa kontrol yapma
  if (db.get(`logdurum_${member.guild.id}`) === 'açık') {
    const logchannel = db.get(`logchannels_${member.guild.id}`);
    const kanal = member.guild.channels.cache.get(logchannel);
    if (kanal) {
      await kanal.send({
        embeds: [embedBuilder.guildMA(client, member, reason)],
      }).catch(() => {});
    }
  }

  //============================================================
};
