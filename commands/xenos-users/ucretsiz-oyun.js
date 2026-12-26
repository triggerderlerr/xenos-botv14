const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const freeGames = require("../../utils/helpers/freeGames");
const settingsPanel = require("../../utils/helpers/settingsPanel");

module.exports = {
  name: "ucretsiz-oyun",
  description: "Epic Games ve Steam ücretsiz oyunlarını ve indirimlerini takip eder.",
  type: 1,
  options: [
    {
      name: "epic",
      description: "Epic Games'te şu an ve yakında ücretsiz olan oyunları gösterir.",
      type: 1,
    },
    {
      name: "steam",
      description: "Steam ücretsiz dağıtımlarını ve öne çıkan indirimleri gösterir.",
      type: 1,
      options: [
        {
          name: "min-indirim",
          description: "En düşük indirim yüzdesi (10-95, varsayılan 50)",
          type: 4,
          required: false,
          min_value: 10,
          max_value: 95,
        },
      ],
    },
    {
      name: "kanal",
      description: "Ücretsiz oyunların (Epic ve Steam) otomatik atılacağı kanalı ayarlar.",
      type: 1,
      options: [
        {
          name: "kanal",
          description: "Ücretsiz oyun bildirimlerinin gönderileceği metin kanalı",
          type: 7,
          required: true,
          channel_types: [0],
        },
        {
          name: "rol",
          description: "Ücretsiz oyun gelince etiketlenecek rol (isteğe bağlı)",
          type: 8,
          required: false,
        },
        {
          name: "epic",
          description: "Epic Games ücretsiz oyunlarını takip et",
          type: 5,
          required: false,
        },
        {
          name: "steam-ucretsiz",
          description: "Steam ücretsiz dağıtımlarını takip et",
          type: 5,
          required: false,
        },
      ],
    },
    {
      name: "indirim-kanal",
      description: "Steam indirimlerinin otomatik atılacağı kanalı ayarlar.",
      type: 1,
      options: [
        {
          name: "kanal",
          description: "İndirim bildirimlerinin gönderileceği metin kanalı",
          type: 7,
          required: true,
          channel_types: [0],
        },
        {
          name: "rol",
          description: "İndirim gelince etiketlenecek rol (isteğe bağlı)",
          type: 8,
          required: false,
        },
        {
          name: "min-indirim",
          description: "Steam indirim bildirimi için en düşük yüzde (10-95)",
          type: 4,
          required: false,
          min_value: 10,
          max_value: 95,
        },
      ],
    },
    {
      name: "kontrol",
      description: "Hemen şimdi kontrol edip yeni fırsatları ayarlı kanallara atar.",
      type: 1,
    },
    {
      name: "kapat",
      description: "Otomatik bildirimleri kapatır.",
      type: 1,
      options: [
        {
          name: "kategori",
          description: "Kapatılacak kategori",
          type: 3,
          required: false,
          choices: [
            { name: "Tümü", value: "tumu" },
            { name: "Sadece ücretsiz oyunlar", value: "ucretsiz" },
            { name: "Sadece indirimler", value: "indirim" },
          ],
        },
      ],
    },
    {
      name: "durum",
      description: "Mevcut takip ayarlarını gösterir.",
      type: 1,
    },
    {
      name: "kurulum",
      description: "Ücretsiz oyun ve indirim ayarlarını butonlu panelle açar.",
      type: 1,
      options: [
        {
          name: "kategori",
          description: "Açılacak başlangıç bölümü",
          type: 3,
          required: false,
          choices: [
            { name: "Ücretsiz Oyunlar", value: "oyunlar_free" },
            { name: "İndirimler", value: "oyunlar_deals" },
          ],
        },
      ],
    },
  ],

  run: async (client, interaction) => {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;

    if (sub === "epic") {
      await interaction.deferReply();
      const { current, upcoming } = await freeGames.fetchEpicFreeGames();
      if (!current.length && !upcoming.length) {
        return interaction.editReply({ content: "Şu an Epic Games verisi alınamadı veya aktif ücretsiz oyun yok." });
      }
      const embeds = [];
      for (const item of [...current, ...upcoming].slice(0, 5)) {
        embeds.push(freeGames.buildDealEmbed(item));
      }
      return interaction.editReply({ embeds });
    }

    if (sub === "steam") {
      await interaction.deferReply();
      const minDiscount = interaction.options.getInteger("min-indirim") ?? 50;
      const [giveaways, deals] = await Promise.all([
        freeGames.fetchSteamFreeGiveaways(),
        freeGames.fetchSteamSpecials(minDiscount),
      ]);

      const embeds = [];
      for (const g of giveaways.slice(0, 2)) {
        embeds.push(freeGames.buildDealEmbed(g));
      }
      for (const d of deals.slice(0, 3)) {
        embeds.push(freeGames.buildDealEmbed(d));
      }

      if (!embeds.length) {
        return interaction.editReply({
          content: `Steam'de şu an aktif ücretsiz dağıtım veya %${minDiscount} ve üzeri öne çıkan indirim bulunamadı.`,
        });
      }
      return interaction.editReply({ embeds });
    }

    if (sub === "durum") {
      const cfg = freeGames.getConfig(guildId);
      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setTitle("Ücretsiz Oyun ve İndirim Takibi")
        .addFields(
          { name: "Ücretsiz Oyun", value: cfg.enabled ? "Açık" : "Kapalı", inline: true },
          { name: "Ücretsiz Kanalı", value: cfg.channelId ? `<#${cfg.channelId}>` : "Ayarlanmamış", inline: true },
          { name: "Ücretsiz Rolü", value: cfg.roleId ? `<@&${cfg.roleId}>` : "Yok", inline: true },
          { name: "Epic ücretsiz", value: cfg.epic ? "Açık" : "Kapalı", inline: true },
          { name: "Steam ücretsiz", value: cfg.steamFree ? "Açık" : "Kapalı", inline: true },
          { name: "\u200b", value: "\u200b", inline: true },
          { name: "İndirim Takibi", value: cfg.dealsEnabled ? "Açık" : "Kapalı", inline: true },
          { name: "İndirim Kanalı", value: cfg.dealsChannelId ? `<#${cfg.dealsChannelId}>` : "Ayarlanmamış", inline: true },
          { name: "İndirim Rolü", value: cfg.dealsRoleId ? `<@&${cfg.dealsRoleId}>` : "Yok", inline: true },
          { name: "En düşük indirim", value: `%${cfg.minDiscount}`, inline: true }
        );
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (
      !interaction.member.permissions.has(PermissionsBitField.Flags.ManageGuild) &&
      !interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)
    ) {
      return interaction.reply({
        content: "Bu ayar için Sunucuyu Yönet yetkisi gerekiyor.",
        ephemeral: true,
      });
    }

    if (sub === "kurulum") {
      const tab = interaction.options.getString("kategori") || "oyunlar_free";
      return interaction.reply({
        ...settingsPanel.renderPanel(interaction.guild, tab),
        ephemeral: true,
      });
    }

    if (sub === "kanal") {
      const prev = freeGames.getConfig(guildId);
      const channel = interaction.options.getChannel("kanal");
      const role = interaction.options.getRole("rol");
      const epic = interaction.options.getBoolean("epic");
      const steamFree = interaction.options.getBoolean("steam-ucretsiz");

      freeGames.saveConfig(guildId, {
        ...prev,
        enabled: true,
        channelId: channel.id,
        roleId: role ? role.id : prev.roleId,
        epic: epic ?? prev.epic,
        steamFree: steamFree ?? prev.steamFree,
      });

      return interaction.reply({
        content:
          `Ücretsiz oyun takibi <#${channel.id}> kanalında açıldı.\n` +
          `İndirimler için ayrı kanal ayarlamak istersen \`/ucretsiz-oyun indirim-kanal\` veya \`/kurulum\` kullanabilirsin.`,
        ephemeral: true,
      });
    }

    if (sub === "indirim-kanal") {
      const prev = freeGames.getConfig(guildId);
      const channel = interaction.options.getChannel("kanal");
      const role = interaction.options.getRole("rol");
      const minDiscount = interaction.options.getInteger("min-indirim");

      freeGames.saveConfig(guildId, {
        ...prev,
        dealsEnabled: true,
        dealsChannelId: channel.id,
        dealsRoleId: role ? role.id : prev.dealsRoleId,
        minDiscount: minDiscount ?? prev.minDiscount,
      });

      return interaction.reply({
        content:
          `Steam indirim takibi <#${channel.id}> kanalında açıldı (en az %${minDiscount ?? prev.minDiscount}).\n` +
          `Hemen denemek için \`/ucretsiz-oyun kontrol\` yazabilirsin.`,
        ephemeral: true,
      });
    }

    if (sub === "kapat") {
      const prev = freeGames.getConfig(guildId);
      const cat = interaction.options.getString("kategori") || "tumu";
      if (cat === "ucretsiz") {
        freeGames.saveConfig(guildId, { ...prev, enabled: false });
        return interaction.reply({ content: "Ücretsiz oyun bildirimleri kapatıldı.", ephemeral: true });
      }
      if (cat === "indirim") {
        freeGames.saveConfig(guildId, { ...prev, dealsEnabled: false });
        return interaction.reply({ content: "İndirim bildirimleri kapatıldı.", ephemeral: true });
      }
      freeGames.saveConfig(guildId, { ...prev, enabled: false, dealsEnabled: false });
      return interaction.reply({ content: "Ücretsiz oyun ve indirim bildirimlerinin tümü kapatıldı.", ephemeral: true });
    }

    // sub === "kontrol"
    const cfg = freeGames.getConfig(guildId);
    const freeActive = Boolean(cfg.enabled && cfg.channelId);
    const dealsActive = Boolean(cfg.dealsEnabled && cfg.dealsChannelId);
    if (!freeActive && !dealsActive) {
      return interaction.reply({
        content: "Hiçbir bildirim kanalı ayarlı değil. `/kurulum` panelinden veya `/ucretsiz-oyun kanal` / `indirim-kanal` ile ayarlayabilirsin.",
        ephemeral: true,
      });
    }

    await interaction.deferReply({ ephemeral: true });
    const sources = await freeGames.fetchAllSources();
    const { freeSent, dealsSent, total } = await freeGames.broadcastSplitToGuild(client, guildId, sources);
    if (total === 0) {
      return interaction.editReply({ content: "Şu an gönderilmemiş yeni fırsat yok." });
    }
    const parts = [];
    if (freeActive) parts.push(`Ücretsiz (<#${cfg.channelId}>): ${freeSent}`);
    if (dealsActive) parts.push(`İndirim (<#${cfg.dealsChannelId}>): ${dealsSent}`);
    return interaction.editReply({ content: `Gönderilen yeni bildirimler:\n${parts.join("\n")}` });
  },
};
