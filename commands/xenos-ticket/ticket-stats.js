const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const db = require("../../utils/database/kv");

module.exports = {
  name: "destek-stats",
  description: "Yetkililerin baktığı ticket sayılarını ve çözülme sürelerini görüntüler.",
  type: 1,
  options: [],

  run: async (client, interaction) => {
    const prefix = `handledTickets_${interaction.guild.id}_`;
    const entries = db
      .all()
      .filter((e) => e.id.startsWith(prefix) && Number(e.data) > 0)
      .map((e) => {
        const userId = e.id.slice(prefix.length);
        const member = interaction.guild.members.cache.get(userId);
        return {
          userId,
          tag: member ? member.user.tag : `<@${userId}>`,
          tickets: Number(e.data),
        };
      })
      .sort((a, b) => b.tickets - a.tickets);

    if (entries.length === 0) {
      return interaction.reply({ content: "Henüz hiçbir ticket ile ilgilenilmemiş.", ephemeral: true });
    }

    const stats = entries.map((e) => ({
      name: e.tag,
      value: `Çözülen destek: **${e.tickets}**`,
      inline: false,
    }));
    const top3 = entries.slice(0, 3);

    const usersPerPage = 10;
    const totalPages = Math.ceil(stats.length / usersPerPage);
    let currentPage = 1;

    const getPageEmbed = (page) => {
      const start = (page - 1) * usersPerPage;
      const end = page * usersPerPage;
      const pageStats = stats.slice(start, end);

      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setTitle("Ticket İstatistikleri")
        .setDescription("Aşağıda, yetkililerin ticket çözme istatistikleri listelenmiştir.")
        .setTimestamp()
        .setFooter({ text: `Sayfa ${page} / ${totalPages} • ${interaction.guild.name}` })
        .setThumbnail(interaction.guild.iconURL() || null);

      embed.addFields({
        name: "Ticket İstatistikleri",
        value: pageStats.map(stat => `${stat.name}\n${stat.value}`).join("\n\n"),
        inline: false
      });

      if (top3.length > 0) {
        embed.addFields({
          name: "En Aktif Kullanıcılar (Top 3)",
          value: top3.map((user, index) => `${index + 1}. ${user.tag} - ${user.tickets} ticket`).join("\n"),
          inline: false
        });
      }

      return embed;
    };

    const buildRow = (page, disabledAll = false) =>
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("prev_page")
          .setLabel("◀️ Geri")
          .setStyle(ButtonStyle.Primary)
          .setDisabled(disabledAll || page === 1),
        new ButtonBuilder()
          .setCustomId("next_page")
          .setLabel("İleri ▶️")
          .setStyle(ButtonStyle.Primary)
          .setDisabled(disabledAll || page === totalPages)
      );

    const reply = await interaction.reply({
      embeds: [getPageEmbed(currentPage)],
      components: [buildRow(currentPage)],
      fetchReply: true,
    });

    const collector = reply.createMessageComponentCollector({
      filter: (i) =>
        i.user.id === interaction.user.id &&
        (i.customId === "prev_page" || i.customId === "next_page"),
      time: 60000,
    });

    collector.on("collect", async (buttonInteraction) => {
      if (buttonInteraction.customId === "next_page" && currentPage < totalPages) {
        currentPage++;
      } else if (buttonInteraction.customId === "prev_page" && currentPage > 1) {
        currentPage--;
      }

      await buttonInteraction
        .update({ embeds: [getPageEmbed(currentPage)], components: [buildRow(currentPage)] })
        .catch(() => {});
    });

    collector.on("end", () => {
      interaction.editReply({ components: [buildRow(currentPage, true)] }).catch(() => {});
    });
  },
};
