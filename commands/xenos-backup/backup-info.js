const { PermissionsBitField, EmbedBuilder } = require("discord.js");
const { isValidBackupId, getBackup, handleBackupAutocomplete } = require("../../utils/helpers/backup");

module.exports = {
  name: "backup-info",
  description: "Yedek bilgilerini gösterir!",
  type: 1,
  options: [
    {
      name: "backup_id",
      description: "Bilgisi gösterilecek yedeği seçin",
      type: 3,
      required: true,
      autocomplete: true,
    },
  ],

  autocomplete: async (client, interaction) => handleBackupAutocomplete(interaction),

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return interaction.reply({ content: "❌ Bu komutu kullanmak için Yönetici yetkisine sahip olmalısın!", ephemeral: true });
    }

    const backupId = (interaction.options.getString("backup_id") || "").trim();
    if (!isValidBackupId(backupId)) {
      return interaction.reply({ content: "❌ Geçersiz yedek ID'si.", ephemeral: true });
    }

    const backupData = getBackup(interaction.user.id, backupId);
    if (!backupData) {
      return interaction.reply({ content: "❌ Belirtilen ID'ye ait bir yedek bulunamadı!", ephemeral: true });
    }

    if (!backupData.server) {
      return interaction.reply({ content: "❌ Yedek verisindeki sunucu bilgileri eksik.", ephemeral: true });
    }

    const createdTs = Number.isFinite(backupData.createdAt) ? `<t:${Math.floor(backupData.createdAt / 1000)}:f>` : "Bilinmiyor";
    const totalMessages = Array.isArray(backupData.channels)
      ? backupData.channels.reduce((sum, ch) => sum + (Array.isArray(ch?.messages) ? ch.messages.length : 0), 0)
      : 0;

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle(`Yedek Bilgisi: ${backupId}`)
      .addFields(
        { name: "Yedek İsmi", value: backupData.name || "İsimsiz", inline: true },
        { name: "Sunucu Adı", value: backupData.server.name || "Bulunamadı", inline: true },
        { name: "Oluşturulma", value: createdTs, inline: true },
        { name: "Doğrulama Seviyesi", value: backupData.server.verificationLevel != null ? String(backupData.server.verificationLevel) : "Bilinmiyor", inline: true },
        { name: "Rol Sayısı", value: String(Array.isArray(backupData.roles) ? backupData.roles.length : 0), inline: true },
        { name: "Kanal Sayısı", value: String(Array.isArray(backupData.channels) ? backupData.channels.length : 0), inline: true },
        { name: "Mesaj Sayısı", value: String(totalMessages), inline: true }
      )
      .setFooter({ text: "Yedek bilgileri başarıyla yüklendi." });

    return interaction.reply({ embeds: [embed] });
  },
};
