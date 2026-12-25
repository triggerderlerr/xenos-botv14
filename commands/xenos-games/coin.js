const { PermissionsBitField } = require("discord.js");
const humanize = require("humanize-duration");
const economy = require("../../utils/helpers/economy");
const { isSafeAssignableRole } = require("../../utils/helpers/rolePanel");

module.exports = {
  name: "coin",
  description: "Sunucu içi coin bakiyesi, günlük ödül, yazı-tura ve rol marketi.",
  type: 1,
  options: [
    {
      name: "bakiye",
      description: "Coin bakiyesini gösterir.",
      type: 1,
      options: [
        { name: "kullanici", description: "Bakılacak kullanıcı (boşsa kendin)", type: 6, required: false },
      ],
    },
    {
      name: "gunluk",
      description: "Günlük coin ödülünü alırsın.",
      type: 1,
    },
    {
      name: "gonder",
      description: "Başka bir üyeye coin gönderirsin.",
      type: 1,
      options: [
        { name: "kullanici", description: "Coin gönderilecek üye", type: 6, required: true },
        { name: "miktar", description: "Gönderilecek miktar", type: 4, required: true, min_value: 1 },
      ],
    },
    {
      name: "yazi-tura",
      description: "Coin bahsiyle yazı-tura atarsın.",
      type: 1,
      options: [
        { name: "miktar", description: "Bahis miktarı (10-5000)", type: 4, required: true, min_value: 10, max_value: 5000 },
        {
          name: "secim",
          description: "Tahminin",
          type: 3,
          required: true,
          choices: [
            { name: "Yazı", value: "yazi" },
            { name: "Tura", value: "tura" },
          ],
        },
      ],
    },
    {
      name: "market",
      description: "Coin ile alınabilen rollerin listesini açar.",
      type: 1,
    },
    {
      name: "market-ekle",
      description: "Coin marketine satılık rol ekler.",
      type: 1,
      options: [
        { name: "rol", description: "Satılacak rol", type: 8, required: true },
        { name: "fiyat", description: "Coin fiyatı", type: 4, required: true, min_value: 1 },
      ],
    },
    {
      name: "market-sil",
      description: "Coin marketinden bir rolü kaldırır.",
      type: 1,
      options: [
        { name: "rol", description: "Kaldırılacak rol", type: 8, required: true },
      ],
    },
  ],

  run: async (client, interaction) => {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;

    if (sub === "bakiye") {
      const target = interaction.options.getUser("kullanici") || interaction.user;
      const bal = economy.getBalance(guildId, target.id);
      return interaction.reply({
        content: `<@${target.id}> bakiyesi: **${bal}** coin.`,
        ephemeral: true,
      });
    }

    if (sub === "gunluk") {
      const res = economy.claimDaily(guildId, interaction.user.id);
      if (!res.ok) {
        const left = humanize(res.remainingMs, { language: "tr", largest: 2, round: true });
        return interaction.reply({
          content: `Günlük ödülünü zaten aldın. Tekrar almak için ${left} beklemelisin.`,
          ephemeral: true,
        });
      }
      const streakText = res.bonus > 0 ? ` (seri bonusu: +${res.bonus}, ${res.streak}. gün)` : "";
      return interaction.reply({
        content: `${res.amount} coin aldın${streakText}. Güncel bakiye: ${res.balance} coin.`,
      });
    }

    if (sub === "gonder") {
      const target = interaction.options.getUser("kullanici");
      const amount = interaction.options.getInteger("miktar");
      if (target.bot || target.id === interaction.user.id) {
        return interaction.reply({ content: "Kendine veya botlara coin gönderemezsin.", ephemeral: true });
      }
      if (!economy.removeCoins(guildId, interaction.user.id, amount)) {
        return interaction.reply({
          content: `Yeterli coinin yok. Güncel bakiye: ${economy.getBalance(guildId, interaction.user.id)}.`,
          ephemeral: true,
        });
      }
      economy.addCoins(guildId, target.id, amount);
      return interaction.reply({
        content: `<@${target.id}> kullanıcısına ${amount} coin gönderdin. Kalan bakiye: ${economy.getBalance(guildId, interaction.user.id)}.`,
      });
    }

    if (sub === "yazi-tura") {
      const amount = interaction.options.getInteger("miktar");
      const guess = interaction.options.getString("secim");
      if (!economy.removeCoins(guildId, interaction.user.id, amount)) {
        return interaction.reply({
          content: `Yeterli coinin yok. Güncel bakiye: ${economy.getBalance(guildId, interaction.user.id)}.`,
          ephemeral: true,
        });
      }
      const result = Math.random() < 0.5 ? "yazi" : "tura";
      const label = result === "yazi" ? "Yazı" : "Tura";
      if (result === guess) {
        const balance = economy.addCoins(guildId, interaction.user.id, amount * 2);
        return interaction.reply({
          content: `Sonuç **${label}**. ${amount} coin kazandın. Güncel bakiye: ${balance}.`,
        });
      }
      const balance = economy.getBalance(guildId, interaction.user.id);
      return interaction.reply({
        content: `Sonuç **${label}**. ${amount} coin kaybettin. Güncel bakiye: ${balance}.`,
      });
    }

    if (sub === "market") {
      return interaction.reply(economy.buildShopPayload(interaction.guild));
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

    const role = interaction.options.getRole("rol");

    if (sub === "market-ekle") {
      const price = interaction.options.getInteger("fiyat");
      const check = isSafeAssignableRole(interaction.guild, role);
      if (!check.ok) {
        return interaction.reply({ content: check.reason, ephemeral: true });
      }
      const items = economy.getShopItems(guildId).filter((i) => i.roleId !== role.id);
      if (items.length >= 25) {
        return interaction.reply({ content: "Markette en fazla 25 rol olabilir.", ephemeral: true });
      }
      items.push({ roleId: role.id, price, label: role.name.slice(0, 80) });
      economy.saveShopItems(guildId, items);
      return interaction.reply({
        content: `<@&${role.id}> ${price} coin fiyatıyla markete eklendi.`,
        ephemeral: true,
      });
    }

    // sub === "market-sil"
    const prev = economy.getShopItems(guildId);
    const next = prev.filter((i) => i.roleId !== role.id);
    if (next.length === prev.length) {
      return interaction.reply({ content: `<@&${role.id}> markette bulunamadı.`, ephemeral: true });
    }
    economy.saveShopItems(guildId, next);
    return interaction.reply({
      content: `<@&${role.id}> marketten kaldırıldı.`,
      ephemeral: true,
    });
  },
};
