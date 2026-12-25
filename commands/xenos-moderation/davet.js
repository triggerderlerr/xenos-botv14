const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const db = require("../../utils/database/kv");
const inviteTracker = require("../../utils/helpers/inviteTracker");

module.exports = {
  name: "davet",
  description: "Sunucu davet sayılarını, sıralamasını ve log kanalını yönetir.",
  type: 1,
  options: [
    {
      name: "bilgi",
      description: "Bir kullanıcının davet istatistiğini gösterir.",
      type: 1,
      options: [
        { name: "kullanici", description: "Bakılacak kullanıcı (boşsa kendin)", type: 6, required: false },
      ],
    },
    {
      name: "siralama",
      description: "Sunucuda en çok davet getirenleri gösterir.",
      type: 1,
    },
    {
      name: "kanal",
      description: "Davet bildirim kanalını ayarlar veya kapatır.",
      type: 1,
      options: [
        {
          name: "kanal",
          description: "Metin kanalı (boş bırakılırsa bildirim kapanır)",
          type: 7,
          required: false,
          channel_types: [0],
        },
      ],
    },
    {
      name: "bonus",
      description: "Bir kullanıcıya bonus davet ekler veya çıkarır.",
      type: 1,
      options: [
        { name: "kullanici", description: "Hedef kullanıcı", type: 6, required: true },
        { name: "miktar", description: "Eklenecek veya çıkarılacak sayı (örn. 5 veya -2)", type: 4, required: true },
      ],
    },
    {
      name: "sifirla",
      description: "Bir kullanıcının veya tüm sunucunun davet verisini sıfırlar.",
      type: 1,
      options: [
        { name: "kullanici", description: "Sadece bu kullanıcı sıfırlansın (boşsa tüm sunucu)", type: 6, required: false },
      ],
    },
  ],

  run: async (client, interaction) => {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;

    if (sub === "bilgi") {
      const target = interaction.options.getUser("kullanici") || interaction.user;
      const stats = inviteTracker.getInviteStats(guildId, target.id);
      const total = inviteTracker.getTotalInvites(stats);
      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setTitle(`${target.username} davet bilgileri`)
        .addFields(
          { name: "Toplam", value: String(total), inline: true },
          { name: "Gerçek", value: String(stats.regular), inline: true },
          { name: "Ayrılan", value: String(stats.left), inline: true },
          { name: "Yeni hesap", value: String(stats.fake), inline: true },
          { name: "Bonus", value: String(stats.bonus), inline: true }
        );
      return interaction.reply({ embeds: [embed] });
    }

    if (sub === "siralama") {
      const rows = inviteTracker.getInviteLeaderboard(guildId).slice(0, 10);
      const desc = rows.length
        ? rows.map((r, i) => `${i + 1}. <@${r.userId}> - ${r.total} davet (${r.regular} gerçek, ${r.left} ayrılan)`).join("\n")
        : "Henüz davet kaydı yok.";
      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setTitle(`${interaction.guild.name} davet sıralaması`)
        .setDescription(desc);
      return interaction.reply({ embeds: [embed] });
    }

    if (
      !interaction.member.permissions.has(PermissionsBitField.Flags.ManageGuild) &&
      !interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)
    ) {
      return interaction.reply({
        content: "Bu işlem için Sunucuyu Yönet yetkisi gerekiyor.",
        ephemeral: true,
      });
    }

    if (sub === "kanal") {
      const ch = interaction.options.getChannel("kanal");
      inviteTracker.saveInviteConfig(guildId, { channelId: ch ? ch.id : null });
      return interaction.reply({
        content: ch
          ? `Davet bildirim kanalı <#${ch.id}> olarak ayarlandı.`
          : "Davet bildirimleri kapatıldı.",
        ephemeral: true,
      });
    }

    if (sub === "bonus") {
      const target = interaction.options.getUser("kullanici");
      const amount = interaction.options.getInteger("miktar");
      const stats = inviteTracker.getInviteStats(guildId, target.id);
      stats.bonus += amount;
      inviteTracker.saveInviteStats(guildId, target.id, stats);
      return interaction.reply({
        content: `<@${target.id}> bonus daveti güncellendi. Yeni toplam: ${inviteTracker.getTotalInvites(stats)}.`,
        ephemeral: true,
      });
    }

    // sub === "sifirla"
    const target = interaction.options.getUser("kullanici");
    if (target) {
      db.delete(`invites_${guildId}_${target.id}`);
      return interaction.reply({
        content: `<@${target.id}> için davet verisi sıfırlandı.`,
        ephemeral: true,
      });
    }
    const keys = db
      .all()
      .filter((e) => e.id.startsWith(`invites_${guildId}_`) || e.id.startsWith(`invitedBy_${guildId}_`));
    for (const entry of keys) db.delete(entry.id);
    return interaction.reply({
      content: "Sunucudaki tüm davet kayıtları sıfırlandı.",
      ephemeral: true,
    });
  },
};
