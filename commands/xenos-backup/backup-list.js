const { PermissionsBitField, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const { listBackups } = require("../../utils/helpers/backup");

module.exports = {
  name: "backup-list",
  description: "Mevcut yedeklerin listesini gösterir",
  type: 1,

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return interaction.reply({ content: "❌ Bu komutu kullanabilmek için Yönetici yetkisine sahip olmalısın!", ephemeral: true });
    }

    const items = listBackups(interaction.user.id);
    if (items.length === 0) {
      return interaction.reply({ content: "Hiç yedek bulunmamaktadır.", ephemeral: true });
    }

    const backupDescriptions = items.map(({ backupId, data }) => {
      if (!data || !data.server) {
        return `\`${backupId}\` — Eksik veya geçersiz yedek`;
      }
      const totalChannels = Array.isArray(data.channels) ? data.channels.length : 0;
      const totalRoles = Array.isArray(data.roles) ? data.roles.length : 0;
      return `\`/backup-load backup_id:${backupId}\`\n**${data.server.name || "Bulunamadı"}** — ${data.name || backupId} (${totalChannels} kanal, ${totalRoles} rol)`;
    });

    const itemsPerPage = 5;
    let currentPage = 0;
    const totalPages = Math.ceil(backupDescriptions.length / itemsPerPage);

    const generateEmbed = (page) => {
      const start = page * itemsPerPage;
      const pageData = backupDescriptions.slice(start, start + itemsPerPage).join("\n\n");
      return new EmbedBuilder()
        .setColor("#2B2D31")
        .setTitle("Mevcut Yedekler")
        .setDescription(pageData)
        .setFooter({ text: `${interaction.guild.name} • Sayfa ${page + 1}/${totalPages}`, iconURL: interaction.guild.iconURL() || undefined })
        .setTimestamp();
    };

    if (totalPages <= 1) {
      return interaction.reply({ embeds: [generateEmbed(0)], ephemeral: true });
    }

    const buildRow = (page, disabledAll = false) =>
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("back")
          .setLabel("Geri")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(disabledAll || page === 0),
        new ButtonBuilder()
          .setCustomId("next")
          .setLabel("İleri")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(disabledAll || page >= totalPages - 1)
      );

    const reply = await interaction.reply({
      embeds: [generateEmbed(currentPage)],
      components: [buildRow(currentPage)],
      fetchReply: true,
      ephemeral: true,
    });

    const collector = reply.createMessageComponentCollector({
      filter: (i) => i.user.id === interaction.user.id,
      time: 60000,
    });

    collector.on("collect", async (i) => {
      if (i.customId === "back" && currentPage > 0) currentPage--;
      else if (i.customId === "next" && currentPage < totalPages - 1) currentPage++;
      await i.update({ embeds: [generateEmbed(currentPage)], components: [buildRow(currentPage)] }).catch(() => {});
    });

    collector.on("end", () => {
      interaction.editReply({ components: [buildRow(currentPage, true)] }).catch(() => {});
    });
  },
};
