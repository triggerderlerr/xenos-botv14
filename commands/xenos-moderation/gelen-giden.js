const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const db = require("../../utils/database/kv");

module.exports = {
  name: "join-leave-log",
  description: "Sunucuya katılan ve ayrılan üyeler için bildirim kanalını yönetir.",
  type: 1,
  options: [
    {
      name: "ayarla",
      description: "Gelen-giden bildirim kanalını ayarlar.",
      type: 1,
      options: [
        {
          name: "kanal",
          description: "Bildirimlerin gönderileceği metin kanalı",
          type: 7,
          required: true,
          channel_types: [0],
        },
      ],
    },
    {
      name: "kapat",
      description: "Gelen-giden bildirimlerini kapatır.",
      type: 1,
    },
    {
      name: "durum",
      description: "Mevcut gelen-giden kanalını gösterir.",
      type: 1,
    },
  ],

  run: async (client, interaction) => {
    if (
      !interaction.member.permissions.has(PermissionsBitField.Flags.ManageGuild) &&
      !interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)
    ) {
      return interaction.reply({
        content: "Bu komutu kullanmak için **Sunucuyu Yönet** yetkisi gerekiyor.",
        ephemeral: true,
      });
    }

    const sub = interaction.options.getSubcommand();
    const key = `gelenGidenKanal_${interaction.guild.id}`;

    if (sub === "ayarla") {
      const kanal = interaction.options.getChannel("kanal");
      db.set(key, kanal.id);
      return interaction.reply({
        content: `Gelen-giden bildirim kanalı <#${kanal.id}> olarak ayarlandı.`,
        ephemeral: true,
      });
    }

    if (sub === "kapat") {
      db.delete(key);
      return interaction.reply({
        content: "Gelen-giden bildirimleri kapatıldı.",
        ephemeral: true,
      });
    }

    const currentId = db.get(key);
    const currentChannel = currentId ? interaction.guild.channels.cache.get(currentId) : null;
    const status = !currentId
      ? "Kapalı"
      : currentChannel
        ? `<#${currentChannel.id}>`
        : "Silinmiş kanal (yeniden ayarla veya kapat)";

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle("Gelen-Giden Kanalı Durumu")
      .setDescription(`**Kanal:** ${status}`)
      .setTimestamp();

    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
