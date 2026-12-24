const { EmbedBuilder } = require("discord.js");

module.exports = {
  name: "kayıt-yardım",
  description: "Kayıt sisteminin nasıl kullanılacağını gösterir.",
  type: 1,
  options: [],

  run: async (client, interaction) => {
    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle("Kayıt Sistemi")
      .setDescription(
        "Kayıt işlemleri doğrudan Discord üzerinden yapılır:\n\n" +
        "`/kayıt` — Üyeyi isim ve rol seçerek kaydeder.\n" +
        "`/kayıt-durum` — Mevcut kayıt ayarlarını gösterir.\n" +
        "`/isim` — Kullanıcının sunucu içi ismini günceller.\n" +
        "**Hoşgeldin butonları** — Kayıt kanalına düşen mesajdan tek tıkla kayıt, atma veya yasaklama yapılabilir."
      )
      .setTimestamp();

    await interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
