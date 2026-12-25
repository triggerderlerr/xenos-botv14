const { PermissionsBitField } = require("discord.js");
const humanize = require("humanize-duration");
const punishSystem = require("../../utils/helpers/punishSystem");

module.exports = {
  name: "jail",
  description: "Kullanıcıyı rollerini yedekleyerek karantinaya alır veya çıkarır.",
  type: 1,
  options: [
    {
      name: "ver",
      description: "Bir üyeyi karantinaya alır.",
      type: 1,
      options: [
        { name: "kullanici", description: "Karantinaya alınacak üye", type: 6, required: true },
        { name: "sebep", description: "Karantina sebebi", type: 3, required: true },
        { name: "sure", description: "Süre, örn: 30 dk, 2 saat, 1 gün (boşsa süresiz)", type: 3, required: false },
      ],
    },
    {
      name: "cikar",
      description: "Karantinadaki üyenin eski rollerini geri verir.",
      type: 1,
      options: [
        { name: "kullanici", description: "Çıkarılacak üye", type: 6, required: true },
        { name: "sebep", description: "Çıkarma sebebi", type: 3, required: false },
      ],
    },
    {
      name: "ayar",
      description: "Karantina rolünü ve log kanalını ayarlar.",
      type: 1,
      options: [
        { name: "rol", description: "Karantina rolü", type: 8, required: true },
        {
          name: "log-kanal",
          description: "Karantina loglarının gideceği metin kanalı",
          type: 7,
          required: false,
          channel_types: [0],
        },
      ],
    },
  ],

  run: async (client, interaction) => {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;

    if (sub === "ayar") {
      if (
        !interaction.member.permissions.has(PermissionsBitField.Flags.ManageGuild) &&
        !interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)
      ) {
        return interaction.reply({
          content: "Bu ayar için Sunucuyu Yönet yetkisi gerekiyor.",
          ephemeral: true,
        });
      }
      const role = interaction.options.getRole("rol");
      const logChannel = interaction.options.getChannel("log-kanal");
      if (role.id === interaction.guild.id || role.managed || !role.editable) {
        return interaction.reply({
          content: "Bu rol karantina rolü olarak kullanılamıyor (yetki sıramı kontrol et).",
          ephemeral: true,
        });
      }
      punishSystem.saveJailConfig(guildId, {
        roleId: role.id,
        logChannelId: logChannel ? logChannel.id : punishSystem.getJailConfig(guildId).logChannelId,
      });
      return interaction.reply({
        content: `Karantina rolü <@&${role.id}> olarak ayarlandı.${logChannel ? `\nLog kanalı: <#${logChannel.id}>` : ""}`,
        ephemeral: true,
      });
    }

    if (!interaction.member.permissions.has(PermissionsBitField.Flags.ModerateMembers)) {
      return interaction.reply({
        content: "Bu komut için Üyelere Zamanaşımı Uygula yetkisi gerekiyor.",
        ephemeral: true,
      });
    }

    const user = interaction.options.getUser("kullanici");

    if (sub === "cikar") {
      const reason = interaction.options.getString("sebep") || "Yetkili tarafından çıkarıldı";
      const res = await punishSystem.unjailMember(interaction.guild, user.id, interaction.user.id, reason);
      if (!res.ok) {
        return interaction.reply({ content: res.error, ephemeral: true });
      }
      return interaction.reply({
        content: `<@${user.id}> karantinadan çıkarıldı. Geri verilen rol: ${res.restoredCount}.`,
      });
    }

    // sub === "ver"
    if (user.id === interaction.user.id || user.id === client.user.id || user.id === interaction.guild.ownerId) {
      return interaction.reply({ content: "Bu kullanıcı karantinaya alınamaz.", ephemeral: true });
    }

    const member =
      interaction.options.getMember("kullanici") ||
      (await interaction.guild.members.fetch(user.id).catch(() => null));

    if (!member) {
      return interaction.reply({ content: "Kullanıcı sunucuda bulunamadı.", ephemeral: true });
    }

    if (
      interaction.user.id !== interaction.guild.ownerId &&
      member.roles.highest.position >= interaction.member.roles.highest.position
    ) {
      return interaction.reply({
        content: "Kendinden üst veya eşit yetkideki birini karantinaya alamazsın.",
        ephemeral: true,
      });
    }

    const reason = interaction.options.getString("sebep");
    const durationInput = interaction.options.getString("sure");
    let durationMs = null;
    if (durationInput) {
      durationMs = punishSystem.parseTurkishDuration(durationInput);
      if (!durationMs) {
        return interaction.reply({
          content: "Geçerli bir süre yaz. Örnek: `30 dk`, `2 saat`, `3 gün`.",
          ephemeral: true,
        });
      }
    }

    const res = await punishSystem.jailMember(interaction.guild, member, interaction.user.id, reason, durationMs);
    if (!res.ok) {
      return interaction.reply({ content: res.error, ephemeral: true });
    }

    const durText = durationMs ? humanize(durationMs, { language: "tr" }) : "Süresiz";
    return interaction.reply({
      content: `<@${user.id}> karantinaya alındı (#${res.record.id}).\nSüre: ${durText}\nSebep: ${reason}\nYedeklenen rol: ${res.savedCount}`,
    });
  },
};
