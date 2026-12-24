const { PermissionsBitField } = require("discord.js");
const snowflake = require("../../utils/snowflake.js");

module.exports = {
  name: "forceban",
  description: "ID ile kullanıcı yasaklarsın!",
  type: 1,
  options: [
    {
      name: "id",
      description: "Lütfen bir kullanıcı ID girin!",
      type: 3,
      required: true,
    },
  ],

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.BanMembers)) {
      return interaction.reply({ content: "Üyeleri Yasakla Yetkin Yok!", ephemeral: true });
    }

    const id = interaction.options.getString("id").trim();
    if (!snowflake.isValid(id)) {
      return interaction.reply({ content: "Geçersiz kullanıcı ID'si.", ephemeral: true });
    }

    if (id === interaction.guild.ownerId || id === interaction.user.id || id === client.user.id) {
      return interaction.reply({ content: "Bu kullanıcıya işlem uygulayamazsın.", ephemeral: true });
    }

    try {
      await interaction.guild.members.ban(id, { reason: `Forceban: ${interaction.user.tag}` });
      return interaction.reply({ content: `\`${id}\` ID'li kullanıcı yasaklandı.` });
    } catch {
      return interaction.reply({
        content: "Kullanıcı yasaklanamadı (yetki yetersiz veya geçersiz ID).",
        ephemeral: true,
      });
    }
  },
};
