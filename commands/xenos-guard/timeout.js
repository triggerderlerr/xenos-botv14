const humanize = require("humanize-duration");
const ms = require("ms");
const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const punishSystem = require("../../utils/helpers/punishSystem");

const MAX_TIMEOUT_MS = 28 * 24 * 60 * 60 * 1000; // Discord sınırı: 28 gün

module.exports = {
  name: "zamanaşımı",
  description: "Belirtilen üyeye süreli zamanaşımı uygular.",
  type: 1,
  options: [
    {
      name: "kullanıcı",
      description: "Bir kullanıcı ID'si ya da etiketi gir.",
      type: 6,
      required: true,
    },
    {
      name: "süre",
      description: "Zamanaşımı süresini gir. Örn: 2 saat",
      type: 3,
      required: true,
    },
    {
      name: "sebep",
      description: "Zamanaşımının sebebini gir.",
      type: 3,
      required: false,
    },
  ],

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.ModerateMembers)) {
      return interaction.reply({
        content: "Bu komutu kullanmak için **Üyelere Zamanaşımı Uygula** yetkisi gerekiyor.",
        ephemeral: true,
      });
    }

    const rawUser = interaction.options.getUser("kullanıcı");
    const toTimeoutMember =
      interaction.options.getMember("kullanıcı") ||
      (await interaction.guild.members.fetch(rawUser.id).catch(() => null));

    if (!toTimeoutMember) {
      return interaction.reply({
        content: "Kullanıcı sunucuda bulunamadı.",
        ephemeral: true,
      });
    }

    if (
      toTimeoutMember.id === interaction.user.id ||
      toTimeoutMember.id === client.user.id ||
      toTimeoutMember.id === interaction.guild.ownerId
    ) {
      return interaction.reply({
        content: "Bu kullanıcıya zamanaşımı uygulanamaz.",
        ephemeral: true,
      });
    }

    if (
      interaction.user.id !== interaction.guild.ownerId &&
      toTimeoutMember.roles.highest.position >= interaction.member.roles.highest.position
    ) {
      return interaction.reply({
        content: "Kendinden üst veya eşit yetkideki bir kullanıcıya zamanaşımı uygulayamazsın.",
        ephemeral: true,
      });
    }

    if (!toTimeoutMember.moderatable) {
      return interaction.reply({
        content: "Botun yetkisi bu kullanıcıya zamanaşımı uygulamak için yetersiz.",
        ephemeral: true,
      });
    }

    const reason = interaction.options.getString("sebep") || undefined;
    const durationInput = interaction.options.getString("süre");
    const durationToMS = ms(
      durationInput
        .replace(/saniye|sn|sc/gi, "s")
        .replace(/dakika|dk/gi, "m")
        .replace(/saat|sa/gi, "h")
        .replace(/gün|gü|g/gi, "d")
        .replace(/hafta|hf/gi, "w")
    );

    if (!durationToMS || durationToMS < 1000) {
      return interaction.reply({
        content: "Geçerli bir süre belirtmelisin. Örnek: `10 dk`, `2 saat`, `3 gün`",
        ephemeral: true,
      });
    }

    if (durationToMS > MAX_TIMEOUT_MS) {
      return interaction.reply({
        content: "Zamanaşımı süresi en fazla **28 gün** olabilir.",
        ephemeral: true,
      });
    }

    try {
      await toTimeoutMember.timeout(durationToMS, reason);
      punishSystem.addSicilRecord(interaction.guild.id, toTimeoutMember.id, {
        type: "zamanasimi",
        reason: reason || "Sebep belirtilmedi",
        moderatorId: interaction.user.id,
        durationMs: durationToMS,
      });
      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setAuthor({
          name: `${toTimeoutMember.user.username} kullanıcısına zamanaşımı uygulandı`,
          iconURL: toTimeoutMember.displayAvatarURL(),
        })
        .addFields(
          { name: "Süre", value: humanize(durationToMS, { language: "tr" }), inline: true },
          { name: "Sebep", value: reason || "Belirtilmemiş.", inline: true }
        )
        .setFooter({
          text: `${interaction.user.username} tarafından uygulandı.`,
          iconURL: interaction.user.displayAvatarURL(),
        })
        .setTimestamp();

      return interaction.reply({ embeds: [embed] });
    } catch (err) {
      console.error("[zamanaşımı]", err.message);
      return interaction.reply({
        content: "Zamanaşımı uygulanırken hata oluştu.",
        ephemeral: true,
      });
    }
  },
};
