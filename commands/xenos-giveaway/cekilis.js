const { ChannelType, PermissionsBitField } = require("discord.js");
const {
  parseDuration,
  getGuildGiveaways,
  saveGuildGiveaways,
  buildGiveawayEmbed,
  buildGiveawayRow,
  finishGiveaway,
} = require("../../utils/helpers/giveaway");

module.exports = {
  name: "çekiliş",
  description: "Sunucuda butonlu ve kalıcı çekiliş yönetir.",
  type: 1,
  options: [
    {
      name: "başlat",
      description: "Yeni bir çekiliş başlatır.",
      type: 1,
      options: [
        { name: "ödül", description: "Çekiliş ödülü", type: 3, required: true },
        { name: "süre", description: "Süre (örn. 10m, 2h, 1d, 1h30m)", type: 3, required: true },
        { name: "kazanan", description: "Kazanan sayısı (1-20)", type: 4, required: true, min_value: 1, max_value: 20 },
        { name: "kanal", description: "Çekilişin yapılacağı kanal", type: 7, required: false, channel_types: [ChannelType.GuildText, ChannelType.GuildAnnouncement] },
      ],
    },
    {
      name: "bitir",
      description: "Devam eden bir çekilişi hemen bitirir.",
      type: 1,
      options: [
        { name: "mesaj_id", description: "Çekiliş mesajının ID'si", type: 3, required: true },
      ],
    },
    {
      name: "yeniden-çek",
      description: "Bitmiş bir çekiliş için yeni kazanan seçer.",
      type: 1,
      options: [
        { name: "mesaj_id", description: "Çekiliş mesajının ID'si", type: 3, required: true },
      ],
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

    if (sub === "başlat") {
      const prize = interaction.options.getString("ödül").trim().slice(0, 120);
      const durationMs = parseDuration(interaction.options.getString("süre"));
      const winnerCount = interaction.options.getInteger("kazanan");
      const channel = interaction.options.getChannel("kanal") || interaction.channel;

      if (!durationMs) {
        return interaction.reply({
          content: "Geçersiz süre. Örnek: `10m`, `2h`, `1d`, `1h30m` (en az `10s`, en fazla `30d`).",
          ephemeral: true,
        });
      }

      if (!channel?.send) {
        return interaction.reply({ content: "Geçerli bir metin kanalı seç.", ephemeral: true });
      }

      const gw = {
        messageId: null,
        channelId: channel.id,
        guildId: interaction.guild.id,
        prize,
        winnerCount,
        endAt: Date.now() + durationMs,
        hostId: interaction.user.id,
        participants: [],
        ended: false,
        winners: [],
      };

      const msg = await channel
        .send({ embeds: [buildGiveawayEmbed(gw)], components: [buildGiveawayRow(false)] })
        .catch(() => null);

      if (!msg) {
        return interaction.reply({
          content: `Mesaj gönderilemedi (${channel}). Kanal izinlerini kontrol et.`,
          ephemeral: true,
        });
      }

      gw.messageId = msg.id;
      const list = getGuildGiveaways(interaction.guild.id);
      list.push(gw);
      saveGuildGiveaways(interaction.guild.id, list);

      return interaction.reply({
        content: `Çekiliş başlatıldı: ${channel} (ID: \`${msg.id}\`)`,
        ephemeral: true,
      });
    }

    const messageId = interaction.options.getString("mesaj_id").trim();
    const res = await finishGiveaway(client, interaction.guild.id, messageId, {
      isReroll: sub === "yeniden-çek",
    });

    if (!res.ok) {
      return interaction.reply({ content: res.error, ephemeral: true });
    }

    return interaction.reply({
      content: sub === "yeniden-çek" ? "Kazanan yeniden çekildi." : "Çekiliş sonlandırıldı.",
      ephemeral: true,
    });
  },
};
