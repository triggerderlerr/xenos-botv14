const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  EmbedBuilder,
} = require("discord.js");
const levelSystem = require("../../utils/helpers/levelSystem");

const TAB_LABELS = {
  level: "Seviye",
  messages: "Mesaj",
  voice: "Ses",
  coin: "Coin",
};

function buildLeaderboardEmbed(guild, mode) {
  const rows = levelSystem.getGuildRanking(guild.id, mode).slice(0, 10);
  const title = `${guild.name} ${TAB_LABELS[mode]} Sıralaması`;

  let body;
  if (!rows.length) {
    body = "Henüz kayıtlı veri yok.";
  } else {
    body = rows
      .map((row, idx) => {
        if (mode === "messages") {
          return `${idx + 1}. <@${row.userId}> - ${row.messages} mesaj`;
        }
        if (mode === "voice") {
          return `${idx + 1}. <@${row.userId}> - ${levelSystem.formatDurationTr(row.voiceMs)}`;
        }
        if (mode === "coin") {
          return `${idx + 1}. <@${row.userId}> - ${row.coins} coin`;
        }
        return `${idx + 1}. <@${row.userId}> - Seviye ${row.level} (${row.totalXp} XP)`;
      })
      .join("\n");
  }

  return new EmbedBuilder()
    .setColor("#2B2D31")
    .setTitle(title)
    .setDescription(body)
    .setTimestamp();
}

function buildTabs(active) {
  return new ActionRowBuilder().addComponents(
    Object.keys(TAB_LABELS).map((key) =>
      new ButtonBuilder()
        .setCustomId(`lb_${key}`)
        .setLabel(TAB_LABELS[key])
        .setStyle(key === active ? ButtonStyle.Primary : ButtonStyle.Secondary)
    )
  );
}

module.exports = {
  name: "siralama",
  description: "Sunucudaki seviye, mesaj, ses ve coin sıralamasını gösterir.",
  type: 1,
  options: [
    {
      name: "tur",
      description: "Hangi sıralama açılsın",
      type: 3,
      required: false,
      choices: [
        { name: "Seviye", value: "level" },
        { name: "Mesaj", value: "messages" },
        { name: "Ses", value: "voice" },
        { name: "Coin", value: "coin" },
      ],
    },
  ],

  run: async (client, interaction) => {
    let mode = interaction.options.getString("tur") || "level";
    const msg = await interaction.reply({
      embeds: [buildLeaderboardEmbed(interaction.guild, mode)],
      components: [buildTabs(mode)],
      fetchReply: true,
    });

    const collector = msg.createMessageComponentCollector({
      componentType: ComponentType.Button,
      filter: (i) => i.user.id === interaction.user.id && i.customId.startsWith("lb_"),
      time: 60000,
    });

    collector.on("collect", async (i) => {
      const next = i.customId.slice(3);
      if (!TAB_LABELS[next]) return;
      mode = next;
      await i.update({
        embeds: [buildLeaderboardEmbed(interaction.guild, mode)],
        components: [buildTabs(mode)],
      }).catch(() => {});
    });

    collector.on("end", () => {
      interaction.editReply({ components: [] }).catch(() => {});
    });
  },
};
