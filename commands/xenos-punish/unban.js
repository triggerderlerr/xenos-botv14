const { PermissionsBitField } = require("discord.js");
const snowflake = require("../../utils/snowflake.js");

module.exports = {
  name: "unban",
  description: "Kullanıcının Yasağını Kaldırırsın!",
  type: 1,
  options: [
    {
      name: "id",
      description: "Kullanıcı ID Girin!",
      type: 3,
      required: true,
    },
  ],

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.BanMembers)) {
      return interaction.reply({ content: "Üyeleri Yasakla Yetkin Yok!", ephemeral: true });
    }

    const userId = interaction.options.getString("id").trim();
    if (!snowflake.isValid(userId)) {
      return interaction.reply({ content: "Geçersiz ID.", ephemeral: true });
    }

    try {
      await interaction.guild.members.unban(userId);
      return interaction.reply({ content: `\`${userId}\` ID'li üyenin yasağı kaldırıldı.` });
    } catch {
      return interaction.reply({
        content: "Bu ID'ye ait aktif bir yasaklama bulunamadı veya yetki yetersiz.",
        ephemeral: true,
      });
    }
  },
};
