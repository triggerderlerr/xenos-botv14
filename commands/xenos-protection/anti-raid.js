const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const security = require("../../utils/helpers/security");

module.exports = {
  name: "anti-raid",
  description: "Toplu giriş ve yeni hesap saldırılarına karşı korumayı yönetir.",
  type: 1,
  options: [
    {
      name: "ac",
      description: "Anti-raid korumasını açar veya ayarlarını günceller.",
      type: 1,
      options: [
        {
          name: "kisi",
          description: "Süre penceresinde kaç giriş olunca tetiklensin (2-50)",
          type: 4,
          required: false,
          min_value: 2,
          max_value: 50,
        },
        {
          name: "saniye",
          description: "Ölçüm süresi saniye cinsinden (3-60)",
          type: 4,
          required: false,
          min_value: 3,
          max_value: 60,
        },
        {
          name: "islem",
          description: "Saldırı sırasında uygulanacak işlem",
          type: 3,
          required: false,
          choices: [
            { name: "Sunucudan at (Kick)", value: "kick" },
            { name: "Yasakla (Ban)", value: "ban" },
            { name: "Karantinaya al (Jail)", value: "jail" },
          ],
        },
        {
          name: "yeni-hesap-gun",
          description: "Bu günden yeni hesapları doğrudan engelle (0 = kapalı)",
          type: 4,
          required: false,
          min_value: 0,
          max_value: 90,
        },
        {
          name: "log-kanal",
          description: "Uyarı mesajlarının gideceği metin kanalı",
          type: 7,
          required: false,
          channel_types: [0],
        },
      ],
    },
    {
      name: "kapat",
      description: "Anti-raid korumasını kapatır.",
      type: 1,
    },
    {
      name: "durum",
      description: "Mevcut anti-raid ayarlarını gösterir.",
      type: 1,
    },
  ],

  run: async (client, interaction) => {
    if (
      !interaction.member.permissions.has(PermissionsBitField.Flags.Administrator) &&
      interaction.user.id !== interaction.guild.ownerId
    ) {
      return interaction.reply({
        content: "Bu komut için Yönetici yetkisi gerekiyor.",
        ephemeral: true,
      });
    }

    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const current = security.getAntiRaidConfig(guildId);

    if (sub === "ac") {
      const next = {
        enabled: true,
        threshold: interaction.options.getInteger("kisi") ?? current.threshold,
        windowSec: interaction.options.getInteger("saniye") ?? current.windowSec,
        action: interaction.options.getString("islem") ?? current.action,
        minAccountDays: interaction.options.getInteger("yeni-hesap-gun") ?? current.minAccountDays,
        logChannelId: interaction.options.getChannel("log-kanal")?.id ?? current.logChannelId,
      };
      security.saveAntiRaidConfig(guildId, next);
      return interaction.reply({
        content:
          `Anti-raid açıldı.\n` +
          `Tetikleyici: ${next.windowSec} saniyede ${next.threshold} giriş\n` +
          `İşlem: ${next.action}\n` +
          `Yeni hesap sınırı: ${next.minAccountDays > 0 ? `${next.minAccountDays} gün` : "Kapalı"}`,
        ephemeral: true,
      });
    }

    if (sub === "kapat") {
      security.saveAntiRaidConfig(guildId, { ...current, enabled: false });
      return interaction.reply({
        content: "Anti-raid kapatıldı.",
        ephemeral: true,
      });
    }

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle("Anti-Raid Durumu")
      .addFields(
        { name: "Durum", value: current.enabled ? "Açık" : "Kapalı", inline: true },
        { name: "Eşik", value: `${current.windowSec} sn içinde ${current.threshold} giriş`, inline: true },
        { name: "İşlem", value: current.action, inline: true },
        { name: "Yeni hesap sınırı", value: current.minAccountDays > 0 ? `${current.minAccountDays} gün` : "Kapalı", inline: true },
        { name: "Log kanalı", value: current.logChannelId ? `<#${current.logChannelId}>` : "Genel log kanalı", inline: true }
      );
    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
