const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const freeGames = require("../../utils/helpers/freeGames");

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
      description: "Yeni ücretsiz oyun ve indirimlerin otomatik atılacağı kanalı ayarlar.",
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
          name: "rol",
          description: "Yeni fırsat gelince etiketlenecek rol (isteğe bağlı)",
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
        {
          name: "steam-indirim",
          description: "Steam indirimlerini takip et",
          type: 5,
          required: false,
        },
      ],
    },
    {
      name: "kontrol",
      description: "Hemen şimdi kontrol edip yeni fırsatları ayarlı kanala atar.",
      type: 1,
    },
    {
      name: "kapat",
      description: "Otomatik ücretsiz oyun bildirimlerini kapatır.",
      type: 1,
    },
    {
      name: "durum",
      description: "Mevcut takip ayarlarını gösterir.",
      type: 1,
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
        .setTitle("Ücretsiz Oyun Takip Durumu")
        .addFields(
          { name: "Durum", value: cfg.enabled ? "Açık" : "Kapalı", inline: true },
          { name: "Kanal", value: cfg.channelId ? `<#${cfg.channelId}>` : "Ayarlanmamış", inline: true },
          { name: "Bildirim rolü", value: cfg.roleId ? `<@&${cfg.roleId}>` : "Yok", inline: true },
          { name: "Epic ücretsiz", value: cfg.epic ? "Açık" : "Kapalı", inline: true },
          { name: "Steam ücretsiz", value: cfg.steamFree ? "Açık" : "Kapalı", inline: true },
          { name: "Steam indirim", value: cfg.steamDeals ? `Açık (en az %${cfg.minDiscount})` : "Kapalı", inline: true }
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

    if (sub === "kanal") {
      const prev = freeGames.getConfig(guildId);
      const channel = interaction.options.getChannel("kanal");
      const role = interaction.options.getRole("rol");
      const minDiscount = interaction.options.getInteger("min-indirim");
      const epic = interaction.options.getBoolean("epic");
      const steamFree = interaction.options.getBoolean("steam-ucretsiz");
      const steamDeals = interaction.options.getBoolean("steam-indirim");

      const next = {
        enabled: true,
        channelId: channel.id,
        roleId: role ? role.id : prev.roleId,
        minDiscount: minDiscount ?? prev.minDiscount,
        epic: epic ?? prev.epic,
        steamFree: steamFree ?? prev.steamFree,
        steamDeals: steamDeals ?? prev.steamDeals,
      };
      freeGames.saveConfig(guildId, next);

      return interaction.reply({
        content:
          `Ücretsiz oyun ve indirim takibi <#${channel.id}> kanalında açıldı.\n` +
          `Bot her 30 dakikada bir kontrol edip yeni fırsatları buraya atacak.\n` +
          `Hemen denemek için \`/ucretsiz-oyun kontrol\` yazabilirsin.`,
        ephemeral: true,
      });
    }

    if (sub === "kapat") {
      const prev = freeGames.getConfig(guildId);
      freeGames.saveConfig(guildId, { ...prev, enabled: false });
      return interaction.reply({
        content: "Otomatik ücretsiz oyun ve indirim bildirimleri kapatıldı.",
        ephemeral: true,
      });
    }

    // sub === "kontrol"
    const cfg = freeGames.getConfig(guildId);
    if (!cfg.enabled || !cfg.channelId) {
      return interaction.reply({
        content: "Otomatik bildirim kanalı ayarlanmamış. Önce `/ucretsiz-oyun kanal` ile bir kanal seç.",
        ephemeral: true,
      });
    }

    await interaction.deferReply({ ephemeral: true });
    const sources = await freeGames.fetchAllSources();
    const sent = await freeGames.broadcastToGuild(client, guildId, sources);
    return interaction.editReply({
      content: sent > 0
        ? `<#${cfg.channelId}> kanalına ${sent} yeni oyun/indirim gönderildi.`
        : "Şu an gönderilmemiş yeni fırsat yok.",
    });
  },
};
