const { ChannelType, EmbedBuilder, PermissionsBitField } = require("discord.js");
const tempVoice = require("../../utils/tempVoice");

module.exports = {
  name: "özel-oda-kur",
  description: "Join-to-Create (özel ses odası) sistemini kurar ve yönetir.",
  type: 1,
  options: [
    {
      name: "kur",
      description: "Özel ses odası kategorisi, lobisi ve kontrol panelini kurar.",
      type: 1,
      options: [
        {
          name: "kategori",
          description: "Özel odaların açılacağı mevcut kategori",
          type: 7,
          required: false,
          channel_types: [ChannelType.GuildCategory],
        },
        {
          name: "lobi_kanalı",
          description: "Oda oluşturmayı tetikleyecek mevcut ses kanalı",
          type: 7,
          required: false,
          channel_types: [ChannelType.GuildVoice],
        },
        {
          name: "panel_kanalı",
          description: "Kontrol panelinin gönderileceği mevcut metin kanalı",
          type: 7,
          required: false,
          channel_types: [ChannelType.GuildText],
        },
        {
          name: "isim_şablonu",
          description: "Varsayılan isim ({user}, {username}, {tag}, {game})",
          type: 3,
          required: false,
        },
        {
          name: "varsayılan_limit",
          description: "Yeni odaların varsayılan kişi limiti (0 = sınırsız)",
          type: 4,
          required: false,
          min_value: 0,
          max_value: 99,
        },
        {
          name: "oto_sahiplen",
          description: "Sahip çıkınca sahipliği otomatik odadaki ilk üyeye aktar",
          type: 3,
          required: false,
          choices: [
            { name: "Aç", value: "aç" },
            { name: "Kapat", value: "kapat" },
          ],
        },
      ],
    },
    {
      name: "ayarlar",
      description: "Mevcut özel oda şablonunu ve varsayılan ayarlarını günceller.",
      type: 1,
      options: [
        {
          name: "isim_şablonu",
          description: "Yeni isim şablonu ({user}, {username}, {tag}, {game})",
          type: 3,
          required: false,
        },
        {
          name: "varsayılan_limit",
          description: "Yeni varsayılan kişi limiti (0 = sınırsız)",
          type: 4,
          required: false,
          min_value: 0,
          max_value: 99,
        },
        {
          name: "oto_sahiplen",
          description: "Sahip çıkınca otomatik devir durumu",
          type: 3,
          required: false,
          choices: [
            { name: "Aç", value: "aç" },
            { name: "Kapat", value: "kapat" },
          ],
        },
      ],
    },
    {
      name: "panel-gönder",
      description: "Kontrol panelini belirtilen metin kanalına yeniden gönderir.",
      type: 1,
      options: [
        {
          name: "kanal",
          description: "Panelin gönderileceği metin kanalı",
          type: 7,
          required: false,
          channel_types: [ChannelType.GuildText],
        },
      ],
    },
    {
      name: "durum",
      description: "Özel ses odası sisteminin mevcut durumunu gösterir.",
      type: 1,
    },
    {
      name: "kaldır",
      description: "Özel ses odası sistemini ve aktif geçici odaları kaldırır.",
      type: 1,
      options: [
        {
          name: "kanalları_sil",
          description: "Botun oluşturduğu kategori, lobi ve panel kanalları silinsin mi?",
          type: 5,
          required: false,
        },
      ],
    },
  ],

  run: async (client, interaction) => {
    if (
      !interaction.member.permissions.has(PermissionsBitField.Flags.ManageChannels) &&
      !interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)
    ) {
      return interaction.reply({
        content: "Bu komutu kullanmak için **Kanalları Yönet** veya **Yönetici** yetkisine sahip olmalısın!",
        ephemeral: true,
      });
    }

    const sub = interaction.options.getSubcommand();
    const guild = interaction.guild;

    if (sub === "kur") {
      await interaction.deferReply({ ephemeral: true });

      const category = interaction.options.getChannel("kategori");
      const lobbyChannel = interaction.options.getChannel("lobi_kanalı");
      const panelChannel = interaction.options.getChannel("panel_kanalı");
      const nameTemplate = interaction.options.getString("isim_şablonu");
      const defaultLimit = interaction.options.getInteger("varsayılan_limit");
      const autoTransferChoice = interaction.options.getString("oto_sahiplen");

      try {
        const res = await tempVoice.setupTempVoice(guild, {
          category,
          lobbyChannel,
          panelChannel,
          createPanel: true,
          ...(nameTemplate ? { nameTemplate } : {}),
          ...(defaultLimit !== null ? { defaultLimit } : {}),
          ...(autoTransferChoice ? { autoTransfer: autoTransferChoice === "aç" } : {}),
        });

        const embed = new EmbedBuilder()
          .setColor("#2B2D31")
          .setTitle("Özel Ses Odası Sistemi Kuruldu")
          .addFields(
            { name: "Kategori", value: res.category ? `${res.category.name}` : "—", inline: true },
            { name: "Lobi Kanalı", value: `<#${res.lobbyChannel.id}>`, inline: true },
            { name: "Panel Kanalı", value: res.panelChannel ? `<#${res.panelChannel.id}>` : "—", inline: true },
            { name: "İsim Şablonu", value: `\`${res.config.nameTemplate}\``, inline: true },
            { name: "Varsayılan Limit", value: res.config.defaultLimit ? `${res.config.defaultLimit}` : "Sınırsız", inline: true },
            { name: "Otomatik Devir", value: res.config.autoTransfer ? "Açık" : "Kapalı", inline: true }
          )
          .setFooter({ text: "Üyeler lobiye katıldığında odaları otomatik açılır." })
          .setTimestamp();

        return interaction.editReply({ embeds: [embed] });
      } catch (err) {
        console.error("[özel-oda-kur]", err);
        return interaction.editReply({
          content: "Kurulum sırasında hata oluştu. Botun **Kanalları Yönet** ve **Üyeleri Taşı** yetkilerinin olduğundan emin ol.",
        });
      }
    }

    if (sub === "ayarlar") {
      const cfg = tempVoice.getConfig(guild.id);
      if (!cfg?.enabled) {
        return interaction.reply({
          content: "Özel ses odası sistemi henüz kurulu değil. Önce `/özel-oda-kur kur` çalıştır.",
          ephemeral: true,
        });
      }

      const nameTemplate = interaction.options.getString("isim_şablonu");
      const defaultLimit = interaction.options.getInteger("varsayılan_limit");
      const autoTransferChoice = interaction.options.getString("oto_sahiplen");

      if (nameTemplate !== null) {
        cfg.nameTemplate = nameTemplate.trim().slice(0, 80) || "🔊 {user}";
      }
      if (defaultLimit !== null) {
        cfg.defaultLimit = defaultLimit;
      }
      if (autoTransferChoice !== null) {
        cfg.autoTransfer = autoTransferChoice === "aç";
      }
      tempVoice.saveConfig(guild.id, cfg);

      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setTitle("Özel Oda Ayarları Güncellendi")
        .addFields(
          { name: "İsim Şablonu", value: `\`${cfg.nameTemplate}\``, inline: true },
          { name: "Varsayılan Limit", value: cfg.defaultLimit ? `${cfg.defaultLimit}` : "Sınırsız", inline: true },
          { name: "Otomatik Devir", value: cfg.autoTransfer ? "Açık" : "Kapalı", inline: true }
        )
        .setTimestamp();

      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (sub === "panel-gönder") {
      const cfg = tempVoice.getConfig(guild.id);
      if (!cfg?.enabled) {
        return interaction.reply({
          content: "Özel ses odası sistemi kurulu değil. Önce `/özel-oda-kur kur` çalıştır.",
          ephemeral: true,
        });
      }

      const targetChannel =
        interaction.options.getChannel("kanal") ||
        (cfg.panelChannelId ? guild.channels.cache.get(cfg.panelChannelId) : null) ||
        interaction.channel;

      if (!targetChannel?.send) {
        return interaction.reply({ content: "Geçerli bir metin kanalı seçilemedi.", ephemeral: true });
      }

      try {
        const msg = await targetChannel.send({
          embeds: [tempVoice.buildControlPanelEmbed(guild)],
          components: tempVoice.buildControlPanelRows(),
        });
        cfg.panelChannelId = targetChannel.id;
        cfg.panelMessageId = msg.id;
        tempVoice.saveConfig(guild.id, cfg);
        return interaction.reply({
          content: `Kontrol paneli <#${targetChannel.id}> kanalına gönderildi.`,
          ephemeral: true,
        });
      } catch {
        return interaction.reply({
          content: "Panel gönderilemedi (kanal izinlerini kontrol et).",
          ephemeral: true,
        });
      }
    }

    if (sub === "durum") {
      const cfg = tempVoice.getConfig(guild.id);
      if (!cfg?.enabled) {
        return interaction.reply({
          content: "Özel ses odası sistemi şu anda **kurulu değil**. Kurmak için `/özel-oda-kur kur` kullan.",
          ephemeral: true,
        });
      }

      const rooms = tempVoice.getRooms(guild.id);
      const activeCount = Object.keys(rooms).filter((id) => guild.channels.cache.has(id)).length;
      const lobbyText = cfg.lobbyChannelId && guild.channels.cache.has(cfg.lobbyChannelId)
        ? `<#${cfg.lobbyChannelId}>`
        : "`Silinmiş`";
      const panelText = cfg.panelChannelId
        ? (guild.channels.cache.has(cfg.panelChannelId) ? `<#${cfg.panelChannelId}>` : "`Silinmiş`")
        : "—";
      const catText = cfg.categoryId
        ? (guild.channels.cache.get(cfg.categoryId)?.name || "`Silinmiş`")
        : "—";

      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setTitle(`${guild.name} — Özel Oda Durumu`)
        .addFields(
          { name: "Durum", value: "Aktif ✅", inline: true },
          { name: "Aktif Oda Sayısı", value: `${activeCount}`, inline: true },
          { name: "Kategori", value: catText, inline: true },
          { name: "Lobi Kanalı", value: lobbyText, inline: true },
          { name: "Panel Kanalı", value: panelText, inline: true },
          { name: "Otomatik Devir", value: cfg.autoTransfer ? "Açık" : "Kapalı", inline: true },
          { name: "İsim Şablonu", value: `\`${cfg.nameTemplate}\``, inline: true },
          { name: "Varsayılan Limit", value: cfg.defaultLimit ? `${cfg.defaultLimit}` : "Sınırsız", inline: true }
        )
        .setTimestamp();

      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (sub === "kaldır") {
      const cfg = tempVoice.getConfig(guild.id);
      if (!cfg) {
        return interaction.reply({
          content: "Kaldırılacak kurulu bir özel ses odası sistemi yok.",
          ephemeral: true,
        });
      }

      await interaction.deferReply({ ephemeral: true });
      const deleteChannelsOption = interaction.options.getBoolean("kanalları_sil");
      const deleteChannels = deleteChannelsOption === null ? true : deleteChannelsOption;
      const res = await tempVoice.teardownTempVoice(guild, { deleteChannels });

      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setTitle("Özel Ses Odası Sistemi Kaldırıldı")
        .setDescription(
          `• Silinen aktif özel oda: **${res.deletedRooms}**\n` +
          `• Silinen kurulum kanalı: **${res.deletedSetupChannels}**`
        )
        .setTimestamp();

      return interaction.editReply({ embeds: [embed] });
    }
  },
};
