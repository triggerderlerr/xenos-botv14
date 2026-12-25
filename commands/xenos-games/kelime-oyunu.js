const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const wordGame = require("../../utils/helpers/wordGame");

module.exports = {
  name: "kelime-oyunu",
  description: "Kelime türetmece kanal oyununu kurar ve puan tablosunu gösterir.",
  type: 1,
  options: [
    {
      name: "baslat",
      description: "Belirtilen kanalda kelime türetmece oyununu başlatır.",
      type: 1,
      options: [
        {
          name: "kanal",
          description: "Oyunun oynanacağı metin kanalı",
          type: 7,
          required: true,
          channel_types: [0],
        },
      ],
    },
    {
      name: "kapat",
      description: "Kelime türetmece oyununu kapatır.",
      type: 1,
    },
    {
      name: "yenile",
      description: "Yeni bir başlangıç kelimesi seçer ve tur listesini temizler.",
      type: 1,
    },
    {
      name: "puanlar",
      description: "Kelime oyununda en çok puan toplayanları gösterir.",
      type: 1,
    },
  ],

  run: async (client, interaction) => {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;

    if (sub === "puanlar") {
      const cfg = wordGame.getConfig(guildId);
      const scores = cfg?.scores && typeof cfg.scores === "object" ? cfg.scores : {};
      const entries = Object.entries(scores)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);

      const desc = entries.length
        ? entries.map(([uid, score], i) => `${i + 1}. <@${uid}> - ${score} kelime`).join("\n")
        : "Henüz kayıtlı puan yok.";

      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setTitle("Kelime Oyunu Puan Tablosu")
        .setDescription(desc);
      if (cfg?.enabled) {
        embed.setFooter({
          text: `Son kelime: ${cfg.currentWord || "-"}, zincir: ${cfg.chain || 0}`,
        });
      }
      return interaction.reply({ embeds: [embed] });
    }

    if (sub === "yenile") {
      if (
        !interaction.member.permissions.has(PermissionsBitField.Flags.ManageMessages) &&
        !interaction.member.permissions.has(PermissionsBitField.Flags.ManageChannels)
      ) {
        return interaction.reply({
          content: "Bu işlem için Mesajları Yönet yetkisi gerekiyor.",
          ephemeral: true,
        });
      }
      const cfg = wordGame.getConfig(guildId);
      if (!cfg?.enabled) {
        return interaction.reply({ content: "Aktif bir kelime oyunu yok.", ephemeral: true });
      }
      const starter = wordGame.pickStarterWord();
      const nextLetter = wordGame.getNextLetter(starter);
      cfg.currentWord = starter;
      cfg.lastLetter = nextLetter;
      cfg.lastUserId = null;
      cfg.usedWords = [starter];
      cfg.chain = 0;
      wordGame.saveConfig(guildId, cfg);

      const ch = interaction.guild.channels.cache.get(cfg.channelId);
      if (ch?.send) {
        ch.send(`Yeni tur başladı. İlk kelime: **${starter}**. Sıradaki harf: **${nextLetter.toLocaleUpperCase("tr-TR")}**.`).catch(() => {});
      }
      return interaction.reply({ content: `Oyun yenilendi. Yeni kelime: **${starter}**.`, ephemeral: true });
    }

    if (
      !interaction.member.permissions.has(PermissionsBitField.Flags.ManageChannels) &&
      !interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)
    ) {
      return interaction.reply({
        content: "Bu işlem için Kanalları Yönet yetkisi gerekiyor.",
        ephemeral: true,
      });
    }

    if (sub === "kapat") {
      const prev = wordGame.getConfig(guildId);
      if (!prev) {
        return interaction.reply({ content: "Oyun zaten kapalı.", ephemeral: true });
      }
      wordGame.saveConfig(guildId, { ...prev, enabled: false });
      return interaction.reply({ content: "Kelime türetmece oyunu kapatıldı.", ephemeral: true });
    }

    // sub === "baslat"
    const channel = interaction.options.getChannel("kanal");
    const prev = wordGame.getConfig(guildId);
    const starter = wordGame.pickStarterWord();
    const nextLetter = wordGame.getNextLetter(starter);
    const next = {
      enabled: true,
      channelId: channel.id,
      currentWord: starter,
      lastLetter: nextLetter,
      lastUserId: null,
      usedWords: [starter],
      chain: 0,
      scores: prev?.scores || {},
    };
    wordGame.saveConfig(guildId, next);

    await channel
      .send(
        `Kelime türetmece başladı. İlk kelime: **${starter}**.\n` +
        `Sıradaki harf: **${nextLetter.toLocaleUpperCase("tr-TR")}**.\n` +
        `Sohbet etmek için mesajının başına \`>\` veya \`!\` koyabilirsin.`
      )
      .catch(() => {});

    return interaction.reply({
      content: `Kelime oyunu <#${channel.id}> kanalında başlatıldı. İlk kelime: **${starter}**.`,
      ephemeral: true,
    });
  },
};
