const {
  EmbedBuilder,
  PermissionsBitField,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");
const db = require("../../utils/database/kv");

module.exports = {
  name: "destek-sistemi",
  description: "Destek talebi panelini ayarlı kanala gönderir.",
  type: 1,
  options: [],

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return interaction.reply({
        content: "Bu komutu kullanmak için **Yönetici** yetkisi gerekiyor.",
        ephemeral: true,
      });
    }

    const sistem = db.get(`desteksistem_${interaction.guild.id}`);
    if (!sistem?.rol || !sistem?.kanal || !sistem?.kategori) {
      return interaction.reply({
        content: "Destek sistemi ayarlanmamış. Önce `/destek-ayarla` komutunu kullan.",
        ephemeral: true,
      });
    }

    const kanal = interaction.guild.channels.cache.get(sistem.kanal);
    if (!kanal?.send) {
      return interaction.reply({
        content: "Destek kanalına erişilemiyor.",
        ephemeral: true,
      });
    }

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("destekbuton")
        .setLabel("Destek Talebi Oluştur")
        .setStyle(ButtonStyle.Primary)
    );

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: `${interaction.guild.name} — Destek`,
        iconURL: interaction.guild.iconURL({ dynamic: true }) || undefined,
      })
      .setDescription(
        "Yardım almak için aşağıdaki butona tıklayarak özel bir destek kanalı açabilirsin. " +
        "Konunu açıkça yazman yeterli, yetkililer en kısa sürede dönüş yapacaktır."
      )
      .setTimestamp();

    try {
      await kanal.send({ embeds: [embed], components: [row] });
      return interaction.reply({
        content: `Destek paneli gönderildi: ${kanal}`,
        ephemeral: true,
      });
    } catch (err) {
      console.error("[ticket panel]", err.message);
      return interaction.reply({
        content: "Mesaj gönderilirken bir hata oluştu.",
        ephemeral: true,
      });
    }
  },
};
