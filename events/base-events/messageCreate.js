const { PermissionsBitField, EmbedBuilder } = require("discord.js");
const db = require("../../utils/database/kv");
const links = require("../../utils/constants/adlinks.json");
const badwords = require("../../utils/constants/badwords.json");
const levelSystem = require("../../utils/helpers/levelSystem");
const wordGame = require("../../utils/helpers/wordGame");

// Bir kez derle (her mesajda yeniden toLowerCase / new RegExp oluşturulmasın)
const AD_LINKS = Array.isArray(links.linkler) ? links.linkler.map((l) => String(l).toLowerCase()) : [];
const BADWORD_REGEXES = Array.isArray(badwords.kufurler)
  ? badwords.kufurler.map((w) => new RegExp(`\\b${String(w).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"))
  : [];

// Anti-spam sayacı bellekte tutulur (her mesajda diske JSON yazmayı önler)
const spamTracker = new Map();
const SPAM_WINDOW_MS = 3000;
const SPAM_LIMIT = 5;

function warnAndAutoDelete(message, text) {
  message.channel
    .send({ content: text, allowedMentions: { users: [message.author.id] } })
    .then((sent) => setTimeout(() => sent.delete().catch(() => {}), 5000))
    .catch(() => {});
}

function sendGuardLog(message, logChannelId, title, guildIconURL) {
  if (!logChannelId) return;
  const logChannel = message.guild.channels.cache.get(logChannelId);
  if (!logChannel) return;

  const safeContent = String(message.content || "(boş)").slice(0, 1000).replace(/```/g, "'''");
  const embed = new EmbedBuilder()
    .setColor("#FF5733")
    .setTitle(title)
    .setDescription(`**Gönderen:** <@${message.author.id}>`)
    .setThumbnail(guildIconURL || null)
    .setFooter({ text: `Sunucu: ${message.guild.name}`, iconURL: guildIconURL || undefined })
    .setTimestamp()
    .setAuthor({ name: message.guild.name, iconURL: guildIconURL || undefined })
    .addFields(
      { name: "Mesajın İçeriği", value: `\`\`\`${safeContent}\`\`\``, inline: false },
      { name: "Kullanıcı ID'si", value: message.author.id, inline: true },
      { name: "Mesajın Oluşturulma Zamanı", value: `<t:${Math.floor(message.createdTimestamp / 1000)}:F>`, inline: true }
    );

  logChannel.send({ embeds: [embed] }).catch(() => {});
}

module.exports = async (client, message) => {
  if (!message.guild || message.author.bot) return;

  const guildId = message.guild.id;

  // AFK çıkışı ve etiket bildirimleri (koruma sistemleri kapalıyken de çalışır)
  const authorAfkKey = `afk_${guildId}_${message.author.id}`;
  if (db.get(authorAfkKey)) {
    db.delete(authorAfkKey);
    warnAndAutoDelete(message, `<@${message.author.id}> artık AFK değil.`);
  }

  if (message.mentions.users.size > 0) {
    const mentioned = [...message.mentions.users.values()]
      .filter((u) => !u.bot && u.id !== message.author.id)
      .slice(0, 3);
    for (const u of mentioned) {
      const mAfk = db.get(`afk_${guildId}_${u.id}`);
      if (!mAfk) continue;
      const reason = typeof mAfk === "object" ? (mAfk.reason || "Belirtilmedi") : String(mAfk);
      const sinceText = mAfk?.since ? ` (<t:${Math.floor(mAfk.since / 1000)}:R>)` : "";
      warnAndAutoDelete(message, `**${u.username}** şu an AFK${sinceText} - Sebep: ${reason}`);
    }
  }

  // Kelime türetmece kanalındaysa önce oyunu işle
  const handledByWordGame = await wordGame.handleWordGameMessage(message).catch(() => false);
  if (handledByWordGame) return;

  const reklamlar = db.get(`reklamengel_${guildId}`);
  const kufur = db.get(`kufurengel_${guildId}`);
  const antispam = db.get(`antispam_${guildId}`);

  const isAdmin = message.member?.permissions?.has(PermissionsBitField.Flags.Administrator);
  const isOwner = message.guild.ownerId === message.author.id;
  let deleted = false;

  if (!isAdmin && !isOwner && (reklamlar === "açık" || kufur === "açık" || antispam === "açık")) {
    const guildIconURL =
      message.guild.iconURL({ dynamic: true, size: 512 }) ||
      message.guild.bannerURL({ dynamic: true, size: 512 });

    const contentLower = String(message.content || "").toLowerCase();

    if (reklamlar === "açık" && AD_LINKS.some((link) => contentLower.includes(link))) {
      deleted = true;
      await message.delete().catch(() => {});
      warnAndAutoDelete(message, `<@${message.author.id}>, bu sunucuda reklam yapmak yasak.`);
      sendGuardLog(message, db.get(`logchannelantireklam_${guildId}`), "Reklam Engellendi", guildIconURL);
    }

    if (kufur === "açık" && BADWORD_REGEXES.some((rx) => rx.test(message.content || ""))) {
      if (!deleted) {
        deleted = true;
        await message.delete().catch(() => {});
      }
      warnAndAutoDelete(message, `<@${message.author.id}>, bu sunucuda küfür etmek yasak.`);
      sendGuardLog(message, db.get(`logchannelantibadword_${guildId}`), "Küfür Engellendi", guildIconURL);
    }

    if (antispam === "açık") {
      const now = Date.now();
      const key = `${guildId}_${message.author.id}`;
      const recent = (spamTracker.get(key) || []).filter((ts) => now - ts < SPAM_WINDOW_MS);

      if (recent.length >= SPAM_LIMIT) {
        if (!deleted) {
          deleted = true;
          await message.delete().catch(() => {});
        }
        warnAndAutoDelete(message, `<@${message.author.id}>, bu sunucuda spam yapmak yasak.`);
      } else {
        recent.push(now);
        spamTracker.set(key, recent);
        if (spamTracker.size > 5000) {
          for (const [k, list] of spamTracker) {
            if (!list.length || now - list[list.length - 1] >= SPAM_WINDOW_MS) spamTracker.delete(k);
          }
        }
      }
    }
  }

  if (!deleted) {
    await levelSystem.handleMessageXp(message).catch(() => {});
  }
};
