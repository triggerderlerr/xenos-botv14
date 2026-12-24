const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const db = require("../../utils/database/kv");

const REQUIRED_PERMS = [
  { flag: PermissionsBitField.Flags.ManageRoles, label: "Rolleri Yönet" },
  { flag: PermissionsBitField.Flags.ManageChannels, label: "Kanalları Yönet" },
  { flag: PermissionsBitField.Flags.ManageGuild, label: "Sunucuyu Yönet" },
  { flag: PermissionsBitField.Flags.ManageMessages, label: "Mesajları Yönet" },
  { flag: PermissionsBitField.Flags.ManageNicknames, label: "Takma Adları Yönet" },
  { flag: PermissionsBitField.Flags.KickMembers, label: "Üyeleri At" },
  { flag: PermissionsBitField.Flags.BanMembers, label: "Üyeleri Yasakla" },
  { flag: PermissionsBitField.Flags.MoveMembers, label: "Üyeleri Taşı" },
  { flag: PermissionsBitField.Flags.ViewAuditLog, label: "Denetim Kaydını Görüntüle" },
  { flag: PermissionsBitField.Flags.ManageWebhooks, label: "Webhookları Yönet" },
  { flag: PermissionsBitField.Flags.SendMessages, label: "Mesaj Gönder" },
  { flag: PermissionsBitField.Flags.EmbedLinks, label: "Bağlantı Yerleştir" },
];

const CONFIGURED_ROLES = [
  { key: "erkek_", label: "Erkek" },
  { key: "kadın_", label: "Kadın" },
  { key: "üye_", label: "Üye" },
  { key: "otorol_", label: "Kayıtsız" },
  { key: "kayityetkili_", label: "Kayıt Yetkilisi" },
];

module.exports = {
  name: "kontrol",
  description: "Botun rol sıralaması ve gerekli izin uyumluluğunu kontrol eder.",
  type: 1,
  options: [],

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

    await interaction.deferReply({ ephemeral: true });

    const guild = interaction.guild;
    await guild.roles.fetch().catch(() => {});
    const botMember = await guild.members.fetchMe();
    const botRole = botMember.roles.highest;
    const isAdmin = botMember.permissions.has(PermissionsBitField.Flags.Administrator);

    // 1. İzin kontrolü
    let missingPerms = 0;
    const permLines = REQUIRED_PERMS.map((p) => {
      const ok = botMember.permissions.has(p.flag);
      if (!ok) missingPerms++;
      return `${ok ? "✅" : "❌"} ${p.label}`;
    });
    if (isAdmin) {
      permLines.unshift("✅ Yönetici (tüm izinler aktif)");
    }

    // 2. Genel rol sıralaması (bot rolünün üstündeki yönetilebilir roller)
    const aboveRoles = [...guild.roles.cache.values()]
      .filter((r) => r.id !== guild.id && !r.managed && r.position > botRole.position)
      .sort((a, b) => b.position - a.position);

    const hierarchyText = aboveRoles.length
      ? aboveRoles.slice(0, 12).map((r) => `⚠️ <@&${r.id}>`).join("\n") +
        (aboveRoles.length > 12 ? `\n…ve ${aboveRoles.length - 12} rol daha` : "")
      : "✅ Tüm normal roller bot rolünün altında.";

    // 3. Ayarlı bot rollerinin durumu
    let brokenRoles = 0;
    const roleStatusLines = CONFIGURED_ROLES.map((item) => {
      const id = db.get(`${item.key}${guild.id}`);
      if (!id) return `— **${item.label}:** Ayarlanmamış`;
      const role = guild.roles.cache.get(id);
      if (!role) {
        brokenRoles++;
        return `❌ **${item.label}:** Silinmiş`;
      }
      if (role.position >= botRole.position) {
        brokenRoles++;
        return `⚠️ **${item.label}:** <@&${role.id}> (bot rolünün üstünde)`;
      }
      return `✅ **${item.label}:** <@&${role.id}>`;
    });

    const ticketRoleId = db.get(`desteksistem_${guild.id}`)?.rol;
    if (ticketRoleId) {
      const tr = guild.roles.cache.get(ticketRoleId);
      if (!tr) {
        brokenRoles++;
        roleStatusLines.push("❌ **Destek Yetkilisi:** Silinmiş");
      } else if (tr.position >= botRole.position) {
        brokenRoles++;
        roleStatusLines.push(`⚠️ **Destek Yetkilisi:** <@&${tr.id}> (bot rolünün üstünde)`);
      } else {
        roleStatusLines.push(`✅ **Destek Yetkilisi:** <@&${tr.id}>`);
      }
    }

    const jtcCfg = db.get(`jtcConfig_${guild.id}`);
    if (jtcCfg?.enabled) {
      const lobby = jtcCfg.lobbyChannelId ? guild.channels.cache.get(jtcCfg.lobbyChannelId) : null;
      if (!lobby) {
        brokenRoles++;
        roleStatusLines.push("❌ **Özel Oda Lobisi:** Silinmiş");
      } else {
        roleStatusLines.push(`✅ **Özel Oda Lobisi:** <#${lobby.id}>`);
      }
    }

    const totalIssues = missingPerms + brokenRoles + (aboveRoles.length > 0 ? 1 : 0);
    const summary =
      totalIssues === 0
        ? "Bot bu sunucuda tam uyumlu çalışmaya hazır."
        : `Tespit edilen sorun: **${missingPerms}** eksik izin, **${brokenRoles}** ayarlı rol sorunu, **${aboveRoles.length}** üst rol.`;

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: `${guild.name} — Uyumluluk Kontrolü`,
        iconURL: guild.iconURL({ dynamic: true }) || undefined,
      })
      .setDescription(`${summary}\n**Bot en yüksek rolü:** <@&${botRole.id}> (sıra: ${botRole.position})`)
      .addFields(
        { name: "Gerekli İzinler", value: permLines.join("\n").slice(0, 1024), inline: true },
        { name: "Üstteki Roller", value: hierarchyText.slice(0, 1024), inline: true },
        { name: "Ayarlı Bot Rolleri", value: roleStatusLines.join("\n").slice(0, 1024), inline: false }
      )
      .setTimestamp();

    return interaction.editReply({ embeds: [embed] });
  },
};
