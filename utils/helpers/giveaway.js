const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require("discord.js");
const db = require("../database/kv");

const PREFIX = "giveaways_";
const MAX_STORED_ENDED = 10;
const MIN_DURATION_MS = 10 * 1000;
const MAX_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
const UNIT_MS = { s: 1000, m: 60000, h: 3600000, d: 86400000 };

let schedulerTimer = null;

function parseDuration(input) {
  const str = String(input || "").trim().toLowerCase();
  const matches = [...str.matchAll(/(\d+)\s*([smhd])/g)];
  if (!matches.length) return null;
  let total = 0;
  for (const [, num, unit] of matches) total += Number(num) * UNIT_MS[unit];
  if (total < MIN_DURATION_MS || total > MAX_DURATION_MS) return null;
  return total;
}

function getGuildGiveaways(guildId) {
  const list = db.get(`${PREFIX}${guildId}`);
  return Array.isArray(list) ? list : [];
}

function saveGuildGiveaways(guildId, list) {
  const active = list.filter((g) => !g.ended);
  const ended = list.filter((g) => g.ended).slice(-MAX_STORED_ENDED);
  db.set(`${PREFIX}${guildId}`, [...active, ...ended]);
}

function pickWinners(participants, count) {
  const pool = [...new Set(participants)];
  const winners = [];
  const limit = Math.min(count, pool.length);
  while (winners.length < limit) {
    const idx = Math.floor(Math.random() * pool.length);
    winners.push(pool.splice(idx, 1)[0]);
  }
  return winners;
}

function buildGiveawayEmbed(gw) {
  const endTs = Math.floor(gw.endAt / 1000);
  const embed = new EmbedBuilder()
    .setColor("#2B2D31")
    .setTitle(gw.prize)
    .addFields(
      { name: "Bitiş", value: gw.ended ? `<t:${endTs}:R> (bitti)` : `<t:${endTs}:R>`, inline: true },
      { name: "Kazanan", value: `${gw.winnerCount}`, inline: true },
      { name: "Katılım", value: `${gw.participants.length}`, inline: true }
    )
    .setFooter({ text: gw.ended ? "Çekiliş sona erdi" : "Katılmak için aşağıdaki butona tıkla" })
    .setTimestamp(gw.endAt);

  if (gw.ended) {
    const winnerText = gw.winners.length
      ? gw.winners.map((id) => `<@${id}>`).join(", ")
      : "Yeterli katılım yok";
    embed.setDescription(`**Kazananlar:** ${winnerText}\n**Başlatan:** <@${gw.hostId}>`);
  } else {
    embed.setDescription(`**Başlatan:** <@${gw.hostId}>`);
  }
  return embed;
}

function buildGiveawayRow(ended = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("gw_join")
      .setLabel(ended ? "Sona Erdi" : "Katıl")
      .setStyle(ended ? ButtonStyle.Secondary : ButtonStyle.Primary)
      .setDisabled(ended)
  );
}

async function finishGiveaway(client, guildId, messageId, { isReroll = false } = {}) {
  const list = getGuildGiveaways(guildId);
  const gw = list.find((g) => g.messageId === messageId);
  if (!gw) return { ok: false, error: "Bu mesaj ID ile kayıtlı bir çekiliş bulunamadı." };
  if (gw.ended && !isReroll) return { ok: false, error: "Bu çekiliş zaten sona ermiş." };
  if (!gw.ended && isReroll) return { ok: false, error: "Henüz bitmemiş bir çekiliş yeniden çekilemez." };

  gw.ended = true;
  gw.winners = pickWinners(gw.participants, gw.winnerCount);
  saveGuildGiveaways(guildId, list);

  const channel = await client.channels.fetch(gw.channelId).catch(() => null);
  if (channel?.isTextBased()) {
    const msg = await channel.messages.fetch(gw.messageId).catch(() => null);
    if (msg) {
      await msg
        .edit({ embeds: [buildGiveawayEmbed(gw)], components: [buildGiveawayRow(true)] })
        .catch(() => {});
    }
    const prefix = isReroll ? "Yeniden çekildi" : "Çekiliş sona erdi";
    const announce = gw.winners.length
      ? `${prefix} — **${gw.prize}**\nKazanan: ${gw.winners.map((id) => `<@${id}>`).join(", ")}`
      : `${prefix} — **${gw.prize}**\nYeterli katılım olmadığı için kazanan belirlenemedi.`;
    await channel
      .send({
        content: announce,
        allowedMentions: { users: gw.winners },
      })
      .catch(() => {});
  }

  return { ok: true, giveaway: gw };
}

function registerGiveawayHandler(client) {
  client.on("interactionCreate", async (interaction) => {
    if (!interaction.isButton() || interaction.customId !== "gw_join") return;
    if (!interaction.guild) return;

    const list = getGuildGiveaways(interaction.guild.id);
    const gw = list.find((g) => g.messageId === interaction.message.id);
    if (!gw || gw.ended) {
      return interaction.reply({
        content: "Bu çekiliş artık aktif değil.",
        ephemeral: true,
      });
    }

    const userId = interaction.user.id;
    const idx = gw.participants.indexOf(userId);
    let joined;
    if (idx === -1) {
      gw.participants.push(userId);
      joined = true;
    } else {
      gw.participants.splice(idx, 1);
      joined = false;
    }
    saveGuildGiveaways(interaction.guild.id, list);

    await interaction.message
      .edit({ embeds: [buildGiveawayEmbed(gw)], components: [buildGiveawayRow(false)] })
      .catch(() => {});

    return interaction.reply({
      content: joined ? "Çekilişe katıldın." : "Çekilişten ayrıldın.",
      ephemeral: true,
    });
  });
}

function startScheduler(client) {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(async () => {
    const now = Date.now();
    const entries = db.all().filter((e) => e.id.startsWith(PREFIX) && Array.isArray(e.data));
    for (const entry of entries) {
      const guildId = entry.id.slice(PREFIX.length);
      for (const gw of entry.data) {
        if (!gw.ended && gw.endAt <= now) {
          await finishGiveaway(client, guildId, gw.messageId).catch((err) =>
            console.error("[giveaway scheduler]", err.message)
          );
        }
      }
    }
  }, 15000);
  if (typeof schedulerTimer.unref === "function") schedulerTimer.unref();
}

module.exports = {
  parseDuration,
  getGuildGiveaways,
  saveGuildGiveaways,
  buildGiveawayEmbed,
  buildGiveawayRow,
  finishGiveaway,
  registerGiveawayHandler,
  startScheduler,
};
