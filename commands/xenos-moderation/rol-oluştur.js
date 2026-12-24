const { PermissionsBitField } = require("discord.js");

module.exports = {
  name: "rol-oluştur",
  description: "Yeni bir rol oluşturursun!",
  type: 1,
  options: [
    {
      name: "isim",
      description: "Oluşturulacak rolün adı!",
      type: 3,
      required: true,
    },
  ],

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageRoles)) {
      return interaction.reply({ content: "Rolleri Yönet Yetkin Yok!", ephemeral: true });
    }

    const isim = interaction.options.getString("isim").trim().slice(0, 100);
    if (!isim) {
      return interaction.reply({ content: "Geçerli bir rol adı gir.", ephemeral: true });
    }

    try {
      const role = await interaction.guild.roles.create({ name: isim });
      return interaction.reply({ content: `<@&${role.id}> rolü oluşturuldu.` });
    } catch {
      return interaction.reply({ content: "Rol oluşturulurken hata oluştu (yetki yetersiz olabilir).", ephemeral: true });
    }
  },
};
