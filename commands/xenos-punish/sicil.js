const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const punishSystem = require("../../utils/helpers/punishSystem");

module.exports = {
  name: "sicil",
  description: "Kullanıcının uyarı, zamanaşımı, karantina ve ban geçmişini gösterir.",
  type: 1,
  options: [
    {
      name: "kullanici",
      description: "Siciline bakılacak kullanıcı (boşsa kendin)",
      type: 6,
      required: false,
    },
    {
      name: "temizle",
      description: "Sicil geçmişini siler (sadece yönetici)",
      type: 5,
      required: false,
    },
  ],

  run: async (client, interaction) => {
    const target = interaction.options.getUser("kullanici") || interaction.user;
    const clear = interaction.options.getBoolean("temizle") || false;
    const isSelf = target.id === interaction.user.id;
    const isMod = interaction.member.permissions.has(PermissionsBitField.Flags.ModerateMembers);
    const isAdmin =
      interaction.member.permissions.has(PermissionsBitField.Flags.Administrator) ||
      interaction.user.id === interaction.guild.ownerId;

    if (clear) {
      if (!isAdmin) {
        return interaction.reply({
          content: "Sicil temizlemek için Yönetici yetkisi gerekiyor.",
          ephemeral: true,
        });
      }
      const deleted = punishSystem.clearAllSicil(interaction.guild.id, target.id);
      return interaction.reply({
        content: `<@${target.id}> için ${deleted} sicil kaydı silindi.`,
        ephemeral: true,
      });
    }

    if (!isSelf && !isMod && !isAdmin) {
      return interaction.reply({
        content: "Başkasının siciline bakmak için Üyelere Zamanaşımı Uygula yetkisi gerekiyor.",
        ephemeral: true,
      });
    }

    const summary = punishSystem.getSicilSummary(interaction.guild.id, target.id);
    const activeJail = punishSystem.getActiveJails(interaction.guild.id)[target.id];
    const recent = summary.records.slice(-10).reverse();

    const lines = recent.length
      ? recent.map((r) => {
          const label = punishSystem.TYPE_LABELS[r.type] || r.type;
          const inactiveTag = r.type === "uyari" && !r.active ? " (kaldırıldı)" : "";
          const ts = Math.floor((r.timestamp || Date.now()) / 1000);
          return `#${r.id} ${label}${inactiveTag} - ${r.reason} (<t:${ts}:d>)`;
        })
      : ["Kayıt yok."];

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle(`${target.username} sicil kaydı`)
      .setDescription(lines.join("\n").slice(0, 3900))
      .addFields(
        { name: "Ceza puanı", value: String(summary.totalPoints), inline: true },
        { name: "Aktif uyarı", value: String(summary.activeWarnings), inline: true },
        { name: "Karantina", value: activeJail ? "Aktif" : "Yok", inline: true }
      );

    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
