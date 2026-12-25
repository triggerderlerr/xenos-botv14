const { PermissionsBitField } = require("discord.js");
const punishSystem = require("../../utils/helpers/punishSystem");

module.exports = {
  name: "kick",
  description: "Kullanıcıyı Sunucudan Atarsın.",
  type: 1,
  options: [
    {
      name: "user",
      description: "Atılacak Kullanıcıyı Seçin.",
      type: 6,
      required: true,
    },
  ],

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.KickMembers)) {
      return interaction.reply({ content: "Üyeleri At Yetkin Yok!", ephemeral: true });
    }

    const rawUser = interaction.options.getUser("user");
    const user =
      interaction.options.getMember("user") ||
      (await interaction.guild.members.fetch(rawUser.id).catch(() => null));

    if (!user) {
      return interaction.reply({ content: "Kullanıcı sunucuda bulunamadı.", ephemeral: true });
    }

    if (user.id === interaction.user.id || user.id === client.user.id || user.id === interaction.guild.ownerId) {
      return interaction.reply({ content: "Bu kullanıcıya işlem uygulayamazsın.", ephemeral: true });
    }

    if (
      interaction.user.id !== interaction.guild.ownerId &&
      interaction.member.roles.highest.position <= user.roles.highest.position
    ) {
      return interaction.reply({ content: "Kendinden üst veya eşit yetkideki kullanıcıları sunucudan atamazsın!", ephemeral: true });
    }

    if (!user.kickable) {
      return interaction.reply({ content: "Botun yetkisi bu kullanıcıyı atmak için yetersiz.", ephemeral: true });
    }

    try {
      await user.kick();
      punishSystem.addSicilRecord(interaction.guild.id, user.id, {
        type: "kick",
        reason: "Sunucudan atıldı",
        moderatorId: interaction.user.id,
      });
      return interaction.reply({ content: `<@${user.id}> sunucudan atıldı.` });
    } catch {
      return interaction.reply({ content: "Kullanıcı atılırken bir hata oluştu.", ephemeral: true });
    }
  },
};
