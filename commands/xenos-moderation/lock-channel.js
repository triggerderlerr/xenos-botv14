const { PermissionsBitField } = require("discord.js");

module.exports = {
  name: "kilitle",
  description: "Bulunduğun kanalı kilitler veya kilidini açar.",
  type: 1,
  options: [],

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
      return interaction.reply({ content: "Kanalları Yönet Yetkin Yok!", ephemeral: true });
    }

    const everyoneId = interaction.guild.id;
    const overwrite = interaction.channel.permissionOverwrites.cache.get(everyoneId);
    const isLocked = overwrite?.deny?.has(PermissionsBitField.Flags.SendMessages);

    try {
      await interaction.channel.permissionOverwrites.edit(everyoneId, {
        SendMessages: isLocked ? null : false,
      });
      return interaction.reply({
        content: isLocked ? "🔓 Kanal kilidi açıldı." : "🔒 Kanal kilitlendi.",
      });
    } catch {
      return interaction.reply({
        content: "Kanal izinleri güncellenemedi (bot yetkisi yetersiz olabilir).",
        ephemeral: true,
      });
    }
  },
};
