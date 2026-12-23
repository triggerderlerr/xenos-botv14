const { PermissionsBitField, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const fs = require("fs").promises;
const path = require("path");
const { getUserBackupsDir } = require("../../utils/helpers/backup");

module.exports = {
  name: "backup-list",
  description: "Mevcut yedeklerin listesini gösterir",
  type: 1,

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return interaction.reply({ content: "❌ Bu komutu kullanabilmek için Yönetici yetkisine sahip olmalısın!", ephemeral: true });
    }

    const backupsDirectory = getUserBackupsDir(interaction.user.id);
    if (!backupsDirectory) {
      return interaction.reply({ content: "❌ Geçersiz kullanıcı ID.", ephemeral: true });
    }

    let backupFiles = [];
    try {
      const entries = await fs.readdir(backupsDirectory);
      backupFiles = entries.filter((file) => file.endsWith(".json"));
    } catch {
      return interaction.reply({ content: "❌ Hiç yedek bulunmamaktadır.", ephemeral: true });
    }

    if (backupFiles.length === 0) {
      return interaction.reply({ content: "❌ Hiç yedek bulunmamaktadır.", ephemeral: true });
    }

    const backupList = await Promise.all(
      backupFiles.map(async (file) => {
        const backupId = file.slice(0, -5);
        try {
          const raw = await fs.readFile(path.join(backupsDirectory, file), "utf-8");
          const data = JSON.parse(raw);
          return {
            backupId,
            createdAt: Number.isFinite(data.createdAt) ? data.createdAt : 0,
            serverName: data.server?.name || "Bulunamadı",
            totalChannels: Array.isArray(data.channels) ? data.channels.length : 0,
            totalRoles: Array.isArray(data.roles) ? data.roles.length : 0,
            corrupt: false,
          };
        } catch (err) {
          console.error("[backup-list] Okunamayan yedek:", file, err.message);
          return {
            backupId,
            createdAt: 0,
            serverName: "Bozuk dosya",
            totalChannels: 0,
            totalRoles: 0,
            corrupt: true,
          };
        }
      })
    );

    backupList.sort((a, b) => b.createdAt - a.createdAt || b.backupId.localeCompare(a.backupId));

    const backupDescriptions = backupList.map((b) =>
      b.corrupt
        ? `\`\`\`/backup-delete backup_id:${b.backupId}\`\`\` - ⚠️ Bozuk yedek dosyası`
        : `\`\`\`/backup-load backup_id:${b.backupId}\`\`\` - Sunucu: **${b.serverName}**\n  - Kanal: ${b.totalChannels} | Rol: ${b.totalRoles}`
    );

    const itemsPerPage = 5;
    let currentPage = 0;
    const totalPages = Math.ceil(backupDescriptions.length / itemsPerPage);

    const generateEmbed = (page) => {
      const start = page * itemsPerPage;
      const pageData = backupDescriptions.slice(start, start + itemsPerPage).join("\n");
      return new EmbedBuilder()
        .setColor(0x7289da)
        .setTitle("Mevcut Yedekler")
        .setDescription(`Kullanıcıya ait mevcut yedekler:\n${pageData}`)
        .setFooter({ text: `Yedek Listesi - ${interaction.guild.name} | Sayfa ${page + 1}/${totalPages}`, iconURL: interaction.guild.iconURL() || undefined })
        .setTimestamp()
        .setThumbnail(interaction.user.displayAvatarURL());
    };

    const buildRow = (page, disabledAll = false) =>
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("back")
          .setLabel("Geri")
          .setStyle(ButtonStyle.Primary)
          .setEmoji("⬅️")
          .setDisabled(disabledAll || page === 0),
        new ButtonBuilder()
          .setCustomId("next")
          .setLabel("İleri")
          .setStyle(ButtonStyle.Primary)
          .setEmoji("➡️")
          .setDisabled(disabledAll || page >= totalPages - 1)
      );

    const reply = await interaction.reply({
      embeds: [generateEmbed(currentPage)],
      components: [buildRow(currentPage)],
      fetchReply: true,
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
      reply.edit({ components: [buildRow(currentPage, true)] }).catch(() => {});
    });
  },
};
