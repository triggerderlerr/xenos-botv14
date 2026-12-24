const { PermissionsBitField } = require("discord.js");
const { isValidBackupId, deleteBackup, handleBackupAutocomplete } = require("../../utils/helpers/backup");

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
    if (!isValidBackupId(backupId)) {
      return interaction.reply({ content: "❌ Geçersiz yedek ID'si.", ephemeral: true });
    }

    if (!deleteBackup(interaction.user.id, backupId)) {
      return interaction.reply({ content: "Belirtilen ID'ye ait bir yedek bulunamadı!", ephemeral: true });
    }

    return interaction.reply({ content: `Yedek silindi: \`${backupId}\`.`, ephemeral: true });
  },
};
