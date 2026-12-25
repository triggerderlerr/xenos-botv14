const {
  ActionRowBuilder,
  EmbedBuilder,
  StringSelectMenuBuilder,
} = require("discord.js");
const db = require("../database/kv");
const { isSafeAssignableRole } = require("./rolePanel");

const DAY_MS = 24 * 60 * 60 * 1000;
const STREAK_RESET_MS = 48 * 60 * 60 * 1000;
const DAILY_BASE = 120;
const DAILY_STREAK_STEP = 15;
const DAILY_STREAK_CAP = 100;

function balanceKey(guildId, userId) {
  return `coins_${guildId}_${userId}`;
}

function dailyKey(guildId, userId) {
  return `daily_${guildId}_${userId}`;
}

function shopKey(guildId) {
  return `coinShop_${guildId}`;
}

function getBalance(guildId, userId) {
  const val = Number(db.get(balanceKey(guildId, userId)));
  return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
}

function addCoins(guildId, userId, amount) {
  const delta = Math.floor(Number(amount) || 0);
  const next = Math.max(0, getBalance(guildId, userId) + delta);
  db.set(balanceKey(guildId, userId), next);
  return next;
}

function removeCoins(guildId, userId, amount) {
  const cost = Math.floor(Number(amount) || 0);
  if (cost <= 0) return false;
  const current = getBalance(guildId, userId);
  if (current < cost) return false;
  db.set(balanceKey(guildId, userId), current - cost);
  return true;
}

function claimDaily(guildId, userId, now = Date.now()) {
  const prev = db.get(dailyKey(guildId, userId)) || { lastClaim: 0, streak: 0 };
  const elapsed = now - (prev.lastClaim || 0);

  if (prev.lastClaim && elapsed < DAY_MS) {
    return {
      ok: false,
      remainingMs: DAY_MS - elapsed,
      nextClaimAt: prev.lastClaim + DAY_MS,
    };
  }

  const streak = prev.lastClaim && elapsed <= STREAK_RESET_MS ? (prev.streak || 0) + 1 : 1;
  const bonus = Math.min(DAILY_STREAK_CAP, (streak - 1) * DAILY_STREAK_STEP);
  const total = DAILY_BASE + bonus;

  db.set(dailyKey(guildId, userId), { lastClaim: now, streak });
  const balance = addCoins(guildId, userId, total);

  return {
    ok: true,
    amount: total,
    bonus,
    streak,
    balance,
  };
}

function getShopItems(guildId) {
  const items = db.get(shopKey(guildId));
  return Array.isArray(items) ? items : [];
}

function saveShopItems(guildId, items) {
  db.set(shopKey(guildId), items.slice(0, 25));
}

function buildShopPayload(guild) {
  const items = getShopItems(guild.id).filter((i) => guild.roles.cache.has(i.roleId));
  if (!items.length) {
    const emptyEmbed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle("Coin Market")
      .setDescription("Markette şu an satılan rol yok. Yetkililer `/coin market-ekle` ile rol ekleyebilir.");
    return { embeds: [emptyEmbed], components: [] };
  }

  const listText = items
    .map((item, idx) => `${idx + 1}. <@&${item.roleId}> - ${item.price} coin`)
    .join("\n");

  const embed = new EmbedBuilder()
    .setColor("#2B2D31")
    .setTitle("Coin Market")
    .setDescription(`Almak istediğin rolü aşağıdaki menüden seç.\n\n${listText}`);

  const menu = new StringSelectMenuBuilder()
    .setCustomId("coin_shop_buy")
    .setPlaceholder("Satın alınacak rolü seç")
    .setMinValues(1)
    .setMaxValues(1)
    .addOptions(
      items.slice(0, 25).map((item) => {
        const role = guild.roles.cache.get(item.roleId);
        return {
          label: String(item.label || role?.name || "Rol").slice(0, 100),
          description: `${item.price} coin`,
          value: item.roleId,
        };
      })
    );

  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(menu)],
  };
}

function registerCoinMarketHandler(client) {
  client.on("interactionCreate", async (interaction) => {
    if (!interaction.isStringSelectMenu() || interaction.customId !== "coin_shop_buy") return;
    if (!interaction.guild || !interaction.member) return;

    const guild = interaction.guild;
    const roleId = interaction.values[0];
    const items = getShopItems(guild.id);
    const item = items.find((i) => i.roleId === roleId);
    if (!item) {
      return interaction.reply({ content: "Bu rol artık markette değil.", ephemeral: true });
    }

    const role = guild.roles.cache.get(roleId);
    const check = isSafeAssignableRole(guild, role);
    if (!check.ok) {
      return interaction.reply({ content: check.reason, ephemeral: true });
    }

    if (interaction.member.roles.cache.has(roleId)) {
      return interaction.reply({ content: `<@&${roleId}> rolü zaten sende var.`, ephemeral: true });
    }

    if (!removeCoins(guild.id, interaction.user.id, item.price)) {
      const bal = getBalance(guild.id, interaction.user.id);
      return interaction.reply({
        content: `Yeterli coinin yok. Gereken: ${item.price}, sende olan: ${bal}.`,
        ephemeral: true,
      });
    }

    try {
      await interaction.member.roles.add(roleId);
      const remaining = getBalance(guild.id, interaction.user.id);
      return interaction.reply({
        content: `<@&${roleId}> rolünü ${item.price} coin karşılığında aldın. Kalan bakiye: ${remaining} coin.`,
        ephemeral: true,
      });
    } catch (err) {
      addCoins(guild.id, interaction.user.id, item.price);
      console.error("[COIN SHOP]", err.message);
      return interaction.reply({
        content: "Rol verilirken hata oluştu, coinin iade edildi.",
        ephemeral: true,
      });
    }
  });
}

module.exports = {
  getBalance,
  addCoins,
  removeCoins,
  claimDaily,
  getShopItems,
  saveShopItems,
  buildShopPayload,
  registerCoinMarketHandler,
};
