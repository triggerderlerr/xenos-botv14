const { PermissionsBitField } = require("discord.js");
const humanize = require("humanize-duration");
const punishSystem = require("../../utils/helpers/punishSystem");

module.exports = {
  name: "uyar",
  description: "Kullanıcıya uyarı verir, uyarı siler veya otomatik ceza sınırını ayarlar.",
  type: 1,
  options: [
    {
      name: "ver",
      description: "Bir üyeye uyarı ekler.",
      type: 1,
      options: [
        { name: "kullanici", description: "Uyarılacak üye", type: 6, required: true },
        { name: "sebep", description: "Uyarı sebebi", type: 3, required: true },
      ],
    },
    {
      name: "sil",
      description: "Kayıt numarasına göre aktif bir uyarıyı kaldırır.",
      type: 1,
      options: [
        { name: "kullanici", description: "Üye", type: 6, required: true },
        { name: "kayit-no", description: "Sicildeki uyarı numarası", type: 4, required: true, min_value: 1 },
      ],
    },
    {
      name: "temizle",
      description: "Bir üyenin tüm aktif uyarılarını kaldırır.",
      type: 1,
      options: [
        { name: "kullanici", description: "Üye", type: 6, required: true },
      ],
    },
    {
      name: "otomatik-ceza",
      description: "Uyarı sayısına göre otomatik zamanaşımı ve karantina sınırını ayarlar.",
      type: 1,
      options: [
        {
          name: "zamanasimi-sinir",
          description: "Kaç uyarıda zamanaşımı verilsin (0 = kapalı)",
          type: 4,
          required: true,
          min_value: 0,
          max_value: 20,
        },
        {
          name: "jail-sinir",
          description: "Kaç uyarıda karantinaya alınsın (0 = kapalı)",
          type: 4,
          required: true,
          min_value: 0,
          max_value: 20,
        },
      ],
    },
  ],

  run: async (client, interaction) => {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;

    if (sub === "temizle" || sub === "otomatik-ceza") {
      if (
        !interaction.member.permissions.has(PermissionsBitField.Flags.ManageGuild) &&
        !interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)
      ) {
        return interaction.reply({
          content: "Bu işlem için Sunucuyu Yönet yetkisi gerekiyor.",
          ephemeral: true,
        });
      }
    } else if (!interaction.member.permissions.has(PermissionsBitField.Flags.ModerateMembers)) {
      return interaction.reply({
        content: "Bu işlem için Üyelere Zamanaşımı Uygula yetkisi gerekiyor.",
        ephemeral: true,
      });
    }

    if (sub === "otomatik-ceza") {
      const timeoutAt = interaction.options.getInteger("zamanasimi-sinir");
      const jailAt = interaction.options.getInteger("jail-sinir");
      const prev = punishSystem.getWarnConfig(guildId);
      punishSystem.saveWarnConfig(guildId, {
        ...prev,
        timeoutAt,
        jailAt,
      });
      return interaction.reply({
        content: `Otomatik ceza güncellendi.\nZamanaşımı sınırı: ${timeoutAt || "Kapalı"}\nKarantina sınırı: ${jailAt || "Kapalı"}`,
        ephemeral: true,
      });
    }

    const user = interaction.options.getUser("kullanici");

    if (sub === "sil") {
      const caseId = interaction.options.getInteger("kayit-no");
      const removed = punishSystem.removeSicilWarning(guildId, user.id, caseId);
      if (!removed) {
        return interaction.reply({
          content: `#${caseId} numaralı aktif uyarı bulunamadı.`,
          ephemeral: true,
        });
      }
      return interaction.reply({
        content: `<@${user.id}> kullanıcısının #${caseId} numaralı uyarısı kaldırıldı.`,
        ephemeral: true,
      });
    }

    if (sub === "temizle") {
      const count = punishSystem.clearActiveWarnings(guildId, user.id);
      return interaction.reply({
        content: `<@${user.id}> için ${count} aktif uyarı kaldırıldı.`,
        ephemeral: true,
      });
    }

    // sub === "ver"
    const reason = interaction.options.getString("sebep");
    if (user.id === interaction.user.id || user.id === client.user.id || user.id === interaction.guild.ownerId) {
      return interaction.reply({ content: "Bu kullanıcıya uyarı verilemez.", ephemeral: true });
    }

    const member =
      interaction.options.getMember("kullanici") ||
      (await interaction.guild.members.fetch(user.id).catch(() => null));

    if (
      member &&
      interaction.user.id !== interaction.guild.ownerId &&
      member.roles.highest.position >= interaction.member.roles.highest.position
    ) {
      return interaction.reply({
        content: "Kendinden üst veya eşit yetkideki birini uyaramazsın.",
        ephemeral: true,
      });
    }

    const record = punishSystem.addSicilRecord(guildId, user.id, {
      type: "uyari",
      reason,
      moderatorId: interaction.user.id,
    });
    const summary = punishSystem.getSicilSummary(guildId, user.id);
    const warnCfg = punishSystem.getWarnConfig(guildId);

    let autoNote = "";
    if (member && warnCfg.jailAt > 0 && summary.activeWarnings >= warnCfg.jailAt) {
      const jCfg = punishSystem.getJailConfig(guildId);
      if (jCfg.roleId) {
        const res = await punishSystem.jailMember(
          interaction.guild,
          member,
          client.user.id,
          `Otomatik ceza (${summary.activeWarnings} uyarı)`,
          null
        );
        if (res.ok) autoNote = `\nOtomatik işlem: Karantinaya alındı.`;
      }
    } else if (member && warnCfg.timeoutAt > 0 && summary.activeWarnings === warnCfg.timeoutAt && member.moderatable) {
      await member.timeout(warnCfg.timeoutMs, `Otomatik ceza (${summary.activeWarnings} uyarı)`).catch(() => {});
      punishSystem.addSicilRecord(guildId, user.id, {
        type: "zamanasimi",
        reason: `Otomatik ceza (${summary.activeWarnings} uyarı)`,
        moderatorId: client.user.id,
        durationMs: warnCfg.timeoutMs,
      });
      autoNote = `\nOtomatik işlem: ${humanize(warnCfg.timeoutMs, { language: "tr" })} zamanaşımı verildi.`;
    }

    return interaction.reply({
      content: `<@${user.id}> uyarıldı (#${record.id}).\nSebep: ${record.reason}\nAktif uyarı: ${summary.activeWarnings}, toplam ceza puanı: ${summary.totalPoints}${autoNote}`,
    });
  },
};
