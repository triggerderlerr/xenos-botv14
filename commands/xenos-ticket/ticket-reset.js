const { PermissionsBitField } = require("discord.js");
const db = require("../../utils/database/kv");

module.exports = {
  name: "destek-sıfırla",
  description: "Destek sistemini sıfırlarsınız.",
  type: 1,
  options: [],
  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return interaction.reply({
        content: "Bu komutu kullanabilmek için `Yönetici` yetkisine sahip olmanız gerekiyor.",
        ephemeral: true,
      });
    }

    const sistem = db.fetch(`desteksistem_${interaction.guild.id}`);
    if (!sistem) {
      return interaction.reply({
        content: "Destek sistemi kurulmamış. Önce ayarlamalısınız.",
        ephemeral: true,
      });
    }

    db.delete(`desteksistem_${interaction.guild.id}`);

    return interaction.reply({
      content: "Destek sistemi başarıyla sıfırlandı.",
      ephemeral: true,
    });
  },
};
