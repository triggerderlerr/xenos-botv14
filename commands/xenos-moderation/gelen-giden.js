const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const db = require("../../utils/database/kv");
const welcomeCard = require("../../utils/helpers/welcomeCard");

module.exports = {
  name: "join-leave-log",
  description: "Sunucuya katılan ve ayrılan üyeler için bildirim kanalını ve görsel kartı yönetir.",
  type: 1,
  options: [
    {
      name: "ayarla",
      description: "Gelen-giden bildirim kanalını ve isteğe bağlı görsel ayarlarını belirler.",
      type: 1,
      options: [
        {
          name: "kanal",
          description: "Bildirimlerin gönderileceği metin kanalı",
          type: 7,
          required: true,
          channel_types: [0],
        },
        {
          name: "gorsel",
          description: "Canvas hoş geldin / güle güle görsel kartı aktif olsun mu?",
          type: 5,
          required: false,
        },
        {
          name: "arkaplan",
          description: "Kart için özel https:// arka plan görsel URL'si",
          type: 3,
          required: false,
        },
      ],
    },
    {
      name: "gorsel",
      description: "Canvas hoş geldin / güle güle görsel kartını açıp kapatır.",
      type: 1,
      options: [
        {
          name: "durum",
          description: "Görsel kart durumu",
          type: 3,
          required: true,
          choices: [
            { name: "Aç", value: "aç" },
            { name: "Kapat", value: "kapat" },
          ],
        },
      ],
    },
    {
      name: "arkaplan",
      description: "Görsel kart için özel https:// arka plan URL'si ayarlar veya varsayılana döndürür.",
      type: 1,
      options: [
        {
          name: "url",
          description: "https:// ile başlayan görsel linki (boş bırakılırsa varsayılana döner)",
          type: 3,
          required: false,
        },
      ],
    },
    {
      name: "test",
      description: "Mevcut ayarlarla kendin için örnek hoş geldin / güle güle kartı önizler.",
      type: 1,
      options: [
        {
          name: "tip",
          description: "Önizlenecek kart tipi",
          type: 3,
          required: false,
          choices: [
            { name: "Hoş Geldin (Katılma)", value: "join" },
            { name: "Güle Güle (Ayrılma)", value: "leave" },
          ],
        },
      ],
    },
    {
      name: "kapat",
      description: "Gelen-giden bildirimlerini ve ilgili ayarları sıfırlar.",
      type: 1,
    },
    {
      name: "durum",
      description: "Mevcut gelen-giden kanalını ve görsel kart ayarlarını gösterir.",
      type: 1,
    },
  ],

  run: async (client, interaction) => {
    if (
      !interaction.member.permissions.has(PermissionsBitField.Flags.ManageGuild) &&
      !interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)
    ) {
      return interaction.reply({
        content: "Bu komutu kullanmak için **Sunucuyu Yönet** yetkisi gerekiyor.",
        ephemeral: true,
      });
    }

    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const channelKey = `gelenGidenKanal_${guildId}`;
    const visualKey = `gelenGidenGorsel_${guildId}`;
    const bgKey = `gelenGidenBg_${guildId}`;

    if (sub === "ayarla") {
      const kanal = interaction.options.getChannel("kanal");
      const gorselOpt = interaction.options.getBoolean("gorsel");
      const bgOpt = interaction.options.getString("arkaplan");

      if (bgOpt !== null && !welcomeCard.isValidHttpsUrl(bgOpt)) {
        return interaction.reply({
          content: "Geçersiz arka plan bağlantısı! Lütfen `https://` ile başlayan geçerli bir görsel URL'si gir.",
          ephemeral: true,
        });
      }

      db.set(channelKey, kanal.id);
      if (gorselOpt !== null) {
        db.set(visualKey, gorselOpt);
      } else if (db.get(visualKey) === undefined) {
        db.set(visualKey, true);
      }
      if (bgOpt !== null) {
        db.set(bgKey, bgOpt.trim());
      }

      const activeVisual = db.get(visualKey) !== false;
      const bgText = bgOpt !== null ? "Özel görsel ayarlandı" : db.get(bgKey) ? "Mevcut özel görsel korunuyor" : "Varsayılan Koyu Tema";
      return interaction.reply({
        content: `Gelen-giden bildirim kanalı <#${kanal.id}> olarak ayarlandı.\n• **Görsel Kart:** ${activeVisual ? "Açık ✅" : "Kapalı ❌"}\n• **Arka Plan:** ${bgText}`,
        ephemeral: true,
      });
    }

    if (sub === "gorsel") {
      const durum = interaction.options.getString("durum");
      const enabled = durum === "aç";
      db.set(visualKey, enabled);
      return interaction.reply({
        content: `Canvas hoş geldin / güle güle görsel kartı **${enabled ? "açıldı ✅" : "kapatıldı ❌"}**.`,
        ephemeral: true,
      });
    }

    if (sub === "arkaplan") {
      const url = interaction.options.getString("url");
      if (!url) {
        db.delete(bgKey);
        return interaction.reply({
          content: "Arka plan sıfırlandı. Artık **Varsayılan Koyu Tema** kullanılacak.",
          ephemeral: true,
        });
      }
      if (!welcomeCard.isValidHttpsUrl(url)) {
        return interaction.reply({
          content: "Geçersiz URL! Lütfen `https://` ile başlayan geçerli bir görsel bağlantısı gir.",
          ephemeral: true,
        });
      }
      db.set(bgKey, url.trim());
      return interaction.reply({
        content: "Özel kart arka planı güncellendi! `/join-leave-log test` ile önizleyebilirsin.",
        ephemeral: true,
      });
    }

    if (sub === "test") {
      const tip = interaction.options.getString("tip") || "join";
      await interaction.deferReply({ ephemeral: true });
      const payload = await welcomeCard.buildJoinLeavePayload(interaction.member, tip);
      return interaction.editReply(payload);
    }

    if (sub === "kapat") {
      db.delete(channelKey);
      db.delete(visualKey);
      db.delete(bgKey);
      return interaction.reply({
        content: "Gelen-giden bildirimleri ve görsel kart ayarları kapatıldı.",
        ephemeral: true,
      });
    }

    const currentId = db.get(channelKey);
    const currentChannel = currentId ? interaction.guild.channels.cache.get(currentId) : null;
    const status = !currentId
      ? "Kapalı"
      : currentChannel
        ? `<#${currentChannel.id}>`
        : "Silinmiş kanal (yeniden ayarla veya kapat)";
    const visualStatus = db.get(visualKey) !== false ? "Açık ✅" : "Kapalı ❌";
    const bgUrl = db.get(bgKey);
    const bgStatus = bgUrl ? `[Özel Görsel](${bgUrl})` : "Varsayılan Koyu Tema";

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle("Gelen-Giden Kanalı Durumu")
      .setDescription(
        `**Kanal:** ${status}\n**Görsel Kart:** ${visualStatus}\n**Arka Plan:** ${bgStatus}`
      )
      .setTimestamp();

    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
