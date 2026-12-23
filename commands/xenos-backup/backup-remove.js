const { PermissionsBitField } = require("discord.js");
const fs = require("fs").promises;
const { getSafeBackupPath, handleBackupAutocomplete } = require("../../utils/helpers/backup");

module.exports = {
  name: "backup-delete",
  description: "Yedek siler!",
  type: 1,
  options: [
    {
      name: "backup_id",
      description: "Silinecek yedeği seçin",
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
    const backupPath = getSafeBackupPath(interaction.user.id, backupId);
    if (!backupPath) {
      return interaction.reply({ content: "❌ Geçersiz yedek ID'si.", ephemeral: true });
    }

    try {
      await fs.unlink(backupPath);
      return interaction.reply(`✅ Yedek başarıyla silindi! Yedek ID: \`${backupId}\``);
    } catch (err) {
      if (err && err.code === "ENOENT") {
        return interaction.reply({ content: "❌ Belirtilen ID'ye ait bir yedek bulunamadı!", ephemeral: true });
      }
      console.error("[backup-delete]", err);
      return interaction.reply({ content: "❌ Yedek silinirken bir hata oluştu.", ephemeral: true });
    }
  },
};
