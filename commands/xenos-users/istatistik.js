const { EmbedBuilder, version: djsVersion } = require("discord.js");
const moment = require("moment");
require("moment-duration-format");
const os = require("os");

module.exports = {
  name: "istatistik",
  description: "Botun istatistiğini görürsün!",
  type: 1,
  options: [],

  run: async (client, interaction) => {
    const uptime = moment
      .duration(client.uptime)
      .format("D [gün], H [saat], m [dakika], s [saniye]");

    const publicCommandCount = [...client.slashCommands.values()].filter(
      (cmd) => cmd.category !== "xenos-developer" && String(cmd.default_member_permissions) !== "0"
    ).length;

    const owner = interaction.guild
      ? await interaction.guild.fetchOwner().catch(() => null)
      : null;

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle(`${client.user.username} - İstatistikler`)
      .addFields(
        { name: "Bellek", value: `${(process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2)} MB`, inline: true },
        { name: "Çalışma Süresi", value: uptime, inline: true },
        { name: "Ping", value: `${client.ws.ping} ms`, inline: true },
        { name: "Sunucular", value: `${client.guilds.cache.size}`, inline: true },
        { name: "Kullanıcılar", value: `${client.users.cache.size}`, inline: true },
        { name: "Komut Sayısı", value: `${publicCommandCount}`, inline: true },
        { name: "Discord.js", value: `v${djsVersion}`, inline: true },
        { name: "Node.js", value: process.version, inline: true },
        { name: "Sistem", value: `${os.type()} (${os.arch()})`, inline: true }
      )
      .setTimestamp();

    if (owner) {
      embed.addFields({
        name: "Sunucu Sahibi",
        value: `<@${owner.id}> (${owner.user.tag})`,
        inline: false,
      });
    }

    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
