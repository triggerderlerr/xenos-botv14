const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const db = require("../../utils/database/kv");
const levelSystem = require("../../utils/helpers/levelSystem");
const { isSafeAssignableRole } = require("../../utils/helpers/rolePanel");

module.exports = {
  name: "seviye-ayarla",
  description: "Seviye bildirimi, rol ödülleri ve XP ayarlarını yönetir.",
  type: 1,
  options: [
    {
      name: "bildirim",
      description: "Seviye atlama mesajının nereye gönderileceğini ayarlar.",
      type: 1,
      options: [
        {
          name: "mod",
          description: "Bildirim modu",
          type: 3,
          required: true,
          choices: [
            { name: "Kapalı", value: "off" },
            { name: "Mesaj yazılan kanal", value: "current" },
            { name: "Özel kanal", value: "channel" },
          ],
        },
        {
          name: "kanal",
          description: "Özel kanal seçtiysen gönderilecek metin kanalı",
          type: 7,
          required: false,
          channel_types: [0],
        },
      ],
    },
    {
      name: "rol-ekle",
      description: "Belirli bir seviyeye ulaşana otomatik rol ekler.",
      type: 1,
      options: [
        {
          name: "seviye",
          description: "Gereken seviye (1-200)",
          type: 4,
          required: true,
          min_value: 1,
          max_value: 200,
        },
        {
          name: "rol",
          description: "Verilecek rol",
          type: 8,
          required: true,
        },
      ],
    },
    {
      name: "rol-sil",
      description: "Belirli bir seviye ödül rolünü kaldırır.",
      type: 1,
      options: [
        {
          name: "seviye",
          description: "Kaldırılacak seviye",
          type: 4,
          required: true,
          min_value: 1,
          max_value: 200,
        },
      ],
    },
    {
      name: "roller",
      description: "Ayarlı seviye ödül rollerini listeler.",
      type: 1,
    },
    {
      name: "xp-ekle",
      description: "Bir kullanıcıya XP ekler.",
      type: 1,
      options: [
        {
          name: "kullanici",
          description: "XP eklenecek kullanıcı",
          type: 6,
          required: true,
        },
        {
          name: "miktar",
          description: "Eklenecek XP miktarı (1-100000)",
          type: 4,
          required: true,
          min_value: 1,
          max_value: 100000,
        },
      ],
    },
    {
      name: "sifirla",
      description: "Bir kullanıcının veya tüm sunucunun seviye verisini sıfırlar.",
      type: 1,
      options: [
        {
          name: "kullanici",
          description: "Sadece bu kullanıcı sıfırlansın (boşsa tüm sunucu)",
          type: 6,
          required: false,
        },
      ],
    },
  ],

  run: async (client, interaction) => {
    if (
      !interaction.member.permissions.has(PermissionsBitField.Flags.ManageGuild) &&
      !interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)
    ) {
      return interaction.reply({
        content: "Bu komut için Sunucuyu Yönet yetkisi gerekiyor.",
        ephemeral: true,
      });
    }

    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;

    if (sub === "bildirim") {
      const mode = interaction.options.getString("mod");
      const channel = interaction.options.getChannel("kanal");
      if (mode === "channel" && !channel) {
        return interaction.reply({
          content: "Özel kanal modunda bir metin kanalı seçmen lazım.",
          ephemeral: true,
        });
      }
      levelSystem.saveLevelConfig(guildId, {
        mode,
        logChannelId: mode === "channel" ? channel.id : null,
      });
      const text =
        mode === "off"
          ? "Seviye atlama bildirimleri kapatıldı. Puan ve süre sayacı çalışmaya devam eder."
          : mode === "current"
            ? "Seviye atlama bildirimleri mesaj yazılan kanala gönderilecek."
            : `Seviye atlama bildirimleri <#${channel.id}> kanalına gönderilecek.`;
      return interaction.reply({ content: text, ephemeral: true });
    }

    if (sub === "rol-ekle") {
      const level = interaction.options.getInteger("seviye");
      const role = interaction.options.getRole("rol");
      const check = isSafeAssignableRole(interaction.guild, role);
      if (!check.ok) {
        return interaction.reply({ content: check.reason, ephemeral: true });
      }
      const roles = levelSystem.getLevelRoles(guildId).filter((r) => r.level !== level);
      roles.push({ level, roleId: role.id });
      levelSystem.saveLevelRoles(guildId, roles);
      return interaction.reply({
        content: `Seviye ${level} için <@&${role.id}> ödül rolü ayarlandı.`,
        ephemeral: true,
      });
    }

    if (sub === "rol-sil") {
      const level = interaction.options.getInteger("seviye");
      const prev = levelSystem.getLevelRoles(guildId);
      const next = prev.filter((r) => r.level !== level);
      if (next.length === prev.length) {
        return interaction.reply({
          content: `Seviye ${level} için kayıtlı rol yok.`,
          ephemeral: true,
        });
      }
      levelSystem.saveLevelRoles(guildId, next);
      return interaction.reply({
        content: `Seviye ${level} ödül rolü kaldırıldı.`,
        ephemeral: true,
      });
    }

    if (sub === "roller") {
      const roles = levelSystem.getLevelRoles(guildId);
      const text = roles.length
        ? roles.map((r) => `Seviye ${r.level}: <@&${r.roleId}>`).join("\n")
        : "Henüz seviye rolü eklenmemiş.";
      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setTitle("Seviye Ödül Rolleri")
        .setDescription(text);
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (sub === "xp-ekle") {
      const user = interaction.options.getUser("kullanici");
      if (user.bot) {
        return interaction.reply({ content: "Botlara XP eklenemez.", ephemeral: true });
      }
      const amount = interaction.options.getInteger("miktar");
      const member = await interaction.guild.members.fetch(user.id).catch(() => null);
      const res = await levelSystem.addXpToUser(interaction.guild, member, user.id, amount, interaction.channel);
      return interaction.reply({
        content: `<@${user.id}> kullanıcısına ${amount} XP eklendi. Güncel seviye: ${res.stats.level}.`,
        ephemeral: true,
      });
    }

    if (sub === "sifirla") {
      const user = interaction.options.getUser("kullanici");
      if (user) {
        db.delete(`userStats_${guildId}_${user.id}`);
        return interaction.reply({
          content: `<@${user.id}> için seviye ve istatistik verisi sıfırlandı.`,
          ephemeral: true,
        });
      }
      const prefix = `userStats_${guildId}_`;
      const keys = db.all().filter((e) => e.id.startsWith(prefix));
      for (const entry of keys) db.delete(entry.id);
      return interaction.reply({
        content: `Sunucudaki ${keys.length} kullanıcının seviye verisi sıfırlandı.`,
        ephemeral: true,
      });
    }
  },
};
