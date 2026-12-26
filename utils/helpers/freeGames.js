const axios = require("axios");
const { EmbedBuilder } = require("discord.js");
const db = require("../database/kv");

const EPIC_URL = "https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=tr&country=TR&allowCountries=TR";
const STEAM_SPECIALS_URL = "https://store.steampowered.com/api/featuredcategories?cc=TR&l=turkish";
const GAMERPOWER_STEAM_URL = "https://www.gamerpower.com/api/giveaways?platform=steam&type=game";

const HTTP_TIMEOUT_MS = 10000;
const CHECK_INTERVAL_MS = 30 * 60 * 1000;
const INITIAL_DELAY_MS = 20 * 1000;
const MAX_SEEN_IDS = 300;

let schedulerTimer = null;
let initialTimer = null;
let isChecking = false;

function cfgKey(guildId) {
  return `freeGamesCfg_${guildId}`;
}

function seenKey(guildId) {
  return `freeGamesSeen_${guildId}`;
}

function getConfig(guildId) {
  const cfg = db.get(cfgKey(guildId));
  if (!cfg || typeof cfg !== "object") {
    return {
      enabled: false,
      channelId: null,
      roleId: null,
      epic: true,
      steamFree: true,
      dealsEnabled: false,
      dealsChannelId: null,
      dealsRoleId: null,
      minDiscount: 50,
    };
  }
  return {
    enabled: Boolean(cfg.enabled),
    channelId: cfg.channelId || null,
    roleId: cfg.roleId || null,
    epic: cfg.epic !== false,
    steamFree: cfg.steamFree !== false,
    dealsEnabled: Boolean(cfg.dealsEnabled),
    dealsChannelId: cfg.dealsChannelId || null,
    dealsRoleId: cfg.dealsRoleId || null,
    minDiscount: Number.isFinite(cfg.minDiscount) ? Math.max(10, Math.min(95, Math.floor(cfg.minDiscount))) : 50,
  };
}

function saveConfig(guildId, cfg) {
  db.set(cfgKey(guildId), cfg);
}

function getSeenSet(guildId) {
  const arr = db.get(seenKey(guildId));
  return new Set(Array.isArray(arr) ? arr : []);
}

function saveSeenSet(guildId, set) {
  const arr = [...set];
  const trimmed = arr.length > MAX_SEEN_IDS ? arr.slice(arr.length - MAX_SEEN_IDS) : arr;
  db.set(seenKey(guildId), trimmed);
}

function formatCents(cents, currency = "USD") {
  const val = (Number(cents) || 0) / 100;
  if (currency === "TRY") return `${val.toFixed(2)} TL`;
  if (currency === "EUR") return `${val.toFixed(2)} EUR`;
  return `$${val.toFixed(2)}`;
}

function pickEpicImage(element) {
  const images = Array.isArray(element?.keyImages) ? element.keyImages : [];
  const preferred = ["OfferImageWide", "DieselStoreFrontWide", "Thumbnail", "OfferImageTall"];
  for (const type of preferred) {
    const found = images.find((img) => img?.type === type && img.url);
    if (found) return found.url;
  }
  return images[0]?.url || null;
}

function pickEpicSlug(element) {
  const candidates = [
    element?.productSlug,
    element?.catalogNs?.mappings?.[0]?.pageSlug,
    element?.offerMappings?.[0]?.pageSlug,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim() && c.trim() !== "[]") {
      return c.trim().replace(/\/home$/i, "");
    }
  }
  return null;
}

async function fetchEpicFreeGames() {
  const current = [];
  const upcoming = [];

  try {
    const res = await axios.get(EPIC_URL, {
      timeout: HTTP_TIMEOUT_MS,
      headers: { "User-Agent": "XenosBot/1.0" },
    });
    const elements = res.data?.data?.Catalog?.searchStore?.elements || [];
    const now = Date.now();

    for (const el of elements) {
      if (!el?.title) continue;
      const slug = pickEpicSlug(el);
      const url = slug ? `https://store.epicgames.com/tr/p/${slug}` : "https://store.epicgames.com/tr/free-games";
      const image = pickEpicImage(el);
      const origFmt = el.price?.totalPrice?.fmtPrice?.originalPrice || null;
      const origPrice = origFmt && origFmt !== "0" ? origFmt : null;

      const activeOffers = el.promotions?.promotionalOffers?.[0]?.promotionalOffers || [];
      const activeFree = activeOffers.find((o) => o?.discountSetting?.discountPercentage === 0);
      if (activeFree) {
        const startMs = Date.parse(activeFree.startDate || "");
        const endMs = Date.parse(activeFree.endDate || "");
        if ((!startMs || now >= startMs) && (!endMs || now <= endMs)) {
          current.push({
            id: `epic:${el.id || el.title}:${activeFree.endDate || "now"}`,
            source: "epic",
            title: el.title,
            url,
            image,
            originalPrice: origPrice,
            endTimestamp: Number.isFinite(endMs) ? Math.floor(endMs / 1000) : null,
            isUpcoming: false,
          });
          continue;
        }
      }

      const upcomingOffers = el.promotions?.upcomingPromotionalOffers?.[0]?.promotionalOffers || [];
      const nextFree = upcomingOffers.find((o) => o?.discountSetting?.discountPercentage === 0);
      if (nextFree) {
        const startMs = Date.parse(nextFree.startDate || "");
        const endMs = Date.parse(nextFree.endDate || "");
        upcoming.push({
          id: `epic-up:${el.id || el.title}:${nextFree.startDate || "soon"}`,
          source: "epic",
          title: el.title,
          url,
          image,
          originalPrice: origPrice,
          startTimestamp: Number.isFinite(startMs) ? Math.floor(startMs / 1000) : null,
          endTimestamp: Number.isFinite(endMs) ? Math.floor(endMs / 1000) : null,
          isUpcoming: true,
        });
      }
    }
  } catch (err) {
    console.warn("[FREE GAMES] Epic API hatası:", err.message);
  }

  return { current, upcoming };
}

async function fetchSteamFreeGiveaways() {
  const list = [];
  try {
    const res = await axios.get(GAMERPOWER_STEAM_URL, {
      timeout: HTTP_TIMEOUT_MS,
      headers: { "User-Agent": "XenosBot/1.0" },
    });
    if (!Array.isArray(res.data)) return list;

    for (const item of res.data) {
      if (!item || item.status !== "Active" || !item.title) continue;
      list.push({
        id: `gp:${item.id}`,
        source: "steam-free",
        title: item.title,
        url: item.open_giveaway_url || item.gamerpower_url || "https://store.steampowered.com/",
        image: item.image || item.thumbnail || null,
        worth: item.worth && item.worth !== "N/A" ? item.worth : null,
        description: String(item.description || "").slice(0, 260),
        endDate: item.end_date && item.end_date !== "N/A" ? item.end_date : null,
      });
    }
  } catch (err) {
    console.warn("[FREE GAMES] GamerPower API hatası:", err.message);
  }
  return list;
}

async function fetchSteamSpecials(minDiscount = 50) {
  const list = [];
  try {
    const res = await axios.get(STEAM_SPECIALS_URL, {
      timeout: HTTP_TIMEOUT_MS,
      headers: { "User-Agent": "XenosBot/1.0" },
    });
    const items = res.data?.specials?.items || [];
    const seenIds = new Set();

    for (const item of items) {
      if (!item || !item.id || !item.name || seenIds.has(item.id)) continue;
      const pct = Number(item.discount_percent) || 0;
      if (pct < minDiscount) continue;
      seenIds.add(item.id);

      list.push({
        id: `steamdeal:${item.id}:${pct}`,
        source: "steam-deal",
        title: item.name,
        url: `https://store.steampowered.com/app/${item.id}`,
        image: item.header_image || item.large_capsule_image || null,
        discountPercent: pct,
        originalPrice: formatCents(item.original_price, item.currency),
        finalPrice: item.final_price === 0 ? "Ücretsiz" : formatCents(item.final_price, item.currency),
        endTimestamp: Number.isFinite(item.discount_expiration) ? item.discount_expiration : null,
      });
    }

    list.sort((a, b) => b.discountPercent - a.discountPercent);
  } catch (err) {
    console.warn("[FREE GAMES] Steam API hatası:", err.message);
  }
  return list;
}

function buildDealEmbed(item) {
  const embed = new EmbedBuilder().setURL(item.url).setTimestamp();

  if (item.source === "epic") {
    embed
      .setColor("#10B981")
      .setTitle(item.title)
      .addFields({ name: "Mağaza", value: "Epic Games", inline: true });

    if (item.isUpcoming) {
      embed.setDescription("Yakında ücretsiz olacak.");
      if (item.startTimestamp) {
        embed.addFields({ name: "Başlangıç", value: `<t:${item.startTimestamp}:F>`, inline: true });
      }
    } else {
      embed.setDescription("Şu an Epic Games üzerinde ücretsiz.");
      if (item.endTimestamp) {
        embed.addFields({ name: "Bitiş", value: `<t:${item.endTimestamp}:R>`, inline: true });
      }
    }
    if (item.originalPrice) {
      embed.addFields({ name: "Normal fiyat", value: item.originalPrice, inline: true });
    }
  } else if (item.source === "steam-free") {
    embed
      .setColor("#10B981")
      .setTitle(item.title)
      .setDescription(item.description || "Steam üzerinde ücretsiz dağıtım aktif.")
      .addFields({ name: "Mağaza", value: "Steam (ücretsiz dağıtım)", inline: true });
    if (item.worth) {
      embed.addFields({ name: "Normal fiyat", value: item.worth, inline: true });
    }
    if (item.endDate) {
      embed.addFields({ name: "Bitiş", value: item.endDate, inline: true });
    }
  } else {
    embed
      .setColor("#3B82F6")
      .setTitle(`${item.title} (%${item.discountPercent} indirim)`)
      .addFields(
        { name: "Mağaza", value: "Steam", inline: true },
        { name: "Normal fiyat", value: item.originalPrice, inline: true },
        { name: "İndirimli fiyat", value: item.finalPrice, inline: true }
      );
    if (item.endTimestamp) {
      embed.addFields({ name: "Bitiş", value: `<t:${item.endTimestamp}:R>`, inline: true });
    }
  }

  if (item.image) embed.setImage(item.image);
  return embed;
}

async function fetchAllSources() {
  const [epic, steamFree, steamDealsAll] = await Promise.all([
    fetchEpicFreeGames(),
    fetchSteamFreeGiveaways(),
    fetchSteamSpecials(10),
  ]);
  return { epic, steamFree, steamDealsAll };
}

function collectFreePending(cfg, seenSet, sources) {
  const pending = [];
  if (cfg.epic) {
    for (const item of sources.epic.current) {
      if (!seenSet.has(item.id)) pending.push(item);
    }
  }
  if (cfg.steamFree) {
    for (const item of sources.steamFree) {
      if (!seenSet.has(item.id)) pending.push(item);
    }
  }
  return pending;
}

function collectDealsPending(cfg, seenSet, sources) {
  const pending = [];
  for (const item of sources.steamDealsAll) {
    if (item.discountPercent < cfg.minDiscount) continue;
    if (!seenSet.has(item.id)) pending.push(item);
  }
  return pending;
}

function collectPendingForConfig(cfg, seenSet, sources) {
  const pending = [];
  if (cfg.enabled) pending.push(...collectFreePending(cfg, seenSet, sources));
  if (cfg.dealsEnabled) pending.push(...collectDealsPending(cfg, seenSet, sources));
  return pending;
}

async function sendBatch(guild, channelId, roleId, items, seen) {
  if (!channelId || !items.length) return 0;
  const channel = guild.channels.cache.get(channelId);
  if (!channel?.send) return 0;

  const mention = roleId && guild.roles.cache.has(roleId) ? `<@&${roleId}>` : null;
  let sentCount = 0;

  for (const item of items.slice(0, 10)) {
    const payload = {
      content: sentCount === 0 && mention ? mention : undefined,
      embeds: [buildDealEmbed(item)],
      allowedMentions: mention ? { roles: [roleId] } : { parse: [] },
    };
    const sent = await channel.send(payload).catch(() => null);
    if (sent) {
      seen.add(item.id);
      sentCount++;
    }
  }

  return sentCount;
}

async function broadcastSplitToGuild(client, guildId, sources) {
  const cfg = getConfig(guildId);
  const freeActive = Boolean(cfg.enabled && cfg.channelId);
  const dealsActive = Boolean(cfg.dealsEnabled && cfg.dealsChannelId);
  if (!freeActive && !dealsActive) return { freeSent: 0, dealsSent: 0, total: 0 };

  const guild = client.guilds.cache.get(guildId);
  if (!guild) return { freeSent: 0, dealsSent: 0, total: 0 };

  const seen = getSeenSet(guildId);
  let freeSent = 0;
  let dealsSent = 0;

  if (freeActive) {
    const freePending = collectFreePending(cfg, seen, sources);
    freeSent = await sendBatch(guild, cfg.channelId, cfg.roleId, freePending, seen);
  }

  if (dealsActive) {
    const dealsPending = collectDealsPending(cfg, seen, sources);
    dealsSent = await sendBatch(guild, cfg.dealsChannelId, cfg.dealsRoleId, dealsPending, seen);
  }

  if (freeSent > 0 || dealsSent > 0) {
    saveSeenSet(guildId, seen);
  }
  return { freeSent, dealsSent, total: freeSent + dealsSent };
}

async function broadcastToGuild(client, guildId, sources) {
  const result = await broadcastSplitToGuild(client, guildId, sources);
  return result.total;
}

async function checkAndBroadcastAll(client) {
  if (isChecking) return;
  const targets = db
    .all()
    .filter((e) => {
      if (!e.id.startsWith("freeGamesCfg_") || !e.data) return false;
      const freeActive = Boolean(e.data.enabled && e.data.channelId);
      const dealsActive = Boolean(e.data.dealsEnabled && e.data.dealsChannelId);
      return freeActive || dealsActive;
    })
    .map((e) => e.id.slice("freeGamesCfg_".length));
  if (!targets.length) return;

  isChecking = true;
  try {
    const sources = await fetchAllSources();
    for (const guildId of targets) {
      await broadcastSplitToGuild(client, guildId, sources).catch((err) => {
        console.warn(`[FREE GAMES] ${guildId}:`, err.message);
      });
    }
  } finally {
    isChecking = false;
  }
}

function startFreeGamesScheduler(client) {
  if (initialTimer) clearTimeout(initialTimer);
  if (schedulerTimer) clearInterval(schedulerTimer);

  initialTimer = setTimeout(() => {
    checkAndBroadcastAll(client).catch(() => {});
  }, INITIAL_DELAY_MS);
  if (typeof initialTimer.unref === "function") initialTimer.unref();

  schedulerTimer = setInterval(() => {
    checkAndBroadcastAll(client).catch(() => {});
  }, CHECK_INTERVAL_MS);
  if (typeof schedulerTimer.unref === "function") schedulerTimer.unref();
}

module.exports = {
  getConfig,
  saveConfig,
  getSeenSet,
  saveSeenSet,
  formatCents,
  pickEpicSlug,
  pickEpicImage,
  fetchEpicFreeGames,
  fetchSteamFreeGiveaways,
  fetchSteamSpecials,
  fetchAllSources,
  collectFreePending,
  collectDealsPending,
  collectPendingForConfig,
  buildDealEmbed,
  broadcastSplitToGuild,
  broadcastToGuild,
  checkAndBroadcastAll,
  startFreeGamesScheduler,
};
