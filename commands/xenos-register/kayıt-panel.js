const { PermissionsBitField } = require("discord.js");
const db = require("../../utils/database/kv");
const register = require("../../utils/register-system");

module.exports = {
  name: "kayıt-panel",
  description: "Kayıt ayarlarını manuel yönetmek için etkileşimli paneli açar.",
  type: 1,
  options: [],

  run: async (client, interaction) => {
    const canManage =
      interaction.member.permissions.has(PermissionsBitField.Flags.Administrator) ||
      (interaction.member.permissions.has(PermissionsBitField.Flags.ManageRoles) &&
        interaction.member.permissions.has(PermissionsBitField.Flags.ManageChannels));

    if (!canManage) {
      return interaction.reply({
        content: "Bu paneli açmak için Yönetici veya Rol/Kanal Yönet yetkisi gerekiyor.",
        ephemeral: true,
      });
    }

    const payload = register.renderPage(interaction.guild, register.PAGES.AYARLAR);
    await interaction.reply(payload);
    const msg = await interaction.fetchReply().catch(() => null);
    if (msg) {
      db.set(register.PANEL_KEY(interaction.guild.id), {
        kanal: interaction.channel.id,
        mesaj: msg.id,
      });
    }
  },
};
