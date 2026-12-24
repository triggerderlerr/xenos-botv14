const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const db = require("../../utils/database/kv");

module.exports = {
  name: "oto-rol",
  description: "Yeni gelen üyelere otomatik verilecek rolü yönetir.",
  type: 1,
  options: [
    {
      name: "ayarla",
      description: "Yeni gelen üyelere verilecek otorolü ayarlar.",
      type: 1,
      options: [
        {
          name: "rol",
          description: "Otomatik verilecek rol (örn. Member veya Kayıtsız)",
          type: 8,
          required: true,
        },
      ],
    },
    {
      name: "kapat",
      description: "Otorol sistemini kapatır.",
      type: 1,
    },
    {
      name: "durum",
      description: "Mevcut otorol ayarını gösterir.",
      type: 1,
    },
  ],

  run: async (client, interaction) => {
    if (
      !interaction.member.permissions.has(PermissionsBitField.Flags.ManageRoles) &&
      !interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)
    ) {
      return interaction.reply({
        content: "Bu komutu kullanmak için **Rolleri Yönet** yetkisi gerekiyor.",
        ephemeral: true,
      });
    }

    const sub = interaction.options.getSubcommand();
    const key = `otorol_${interaction.guild.id}`;

    if (sub === "ayarla") {
      const role = interaction.options.getRole("rol");
      if (role.id === interaction.guild.id || role.managed) {
        return interaction.reply({
          content: "Bu rol otorol olarak ayarlanamaz.",
          ephemeral: true,
        });
      }

      const botMember = await interaction.guild.members.fetchMe();
      if (role.position >= botMember.roles.highest.position) {
        return interaction.reply({
          content: `Bot rolü **@${role.name}** rolünün altında. Önce bot rolünü yukarı taşı.`,
          ephemeral: true,
        });
      }

      db.set(key, role.id);
      return interaction.reply({
        content: `Otorol <@&${role.id}> olarak ayarlandı. Artık sunucuya katılan tüm üyelere (botlar dahil) otomatik verilecek.`,
        ephemeral: true,
      });
    }

    if (sub === "kapat") {
      db.delete(key);
      return interaction.reply({
        content: "Otorol kapatıldı.",
        ephemeral: true,
      });
    }

    const currentId = db.get(key);
    const currentRole = currentId ? interaction.guild.roles.cache.get(currentId) : null;
    const status = !currentId
      ? "Kapalı"
      : currentRole
        ? `<@&${currentRole.id}>`
        : "Silinmiş rol (yeniden ayarla veya kapat)";

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle("Otorol Durumu")
      .setDescription(`**Rol:** ${status}`)
      .setTimestamp();

    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
