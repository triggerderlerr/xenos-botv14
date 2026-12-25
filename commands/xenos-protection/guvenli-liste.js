const { EmbedBuilder } = require("discord.js");
const config = require("../../utils/constants/config.json");
const security = require("../../utils/helpers/security");

module.exports = {
  name: "guvenli-liste",
  description: "Koruma sistemlerinden muaf olacak üyeleri, rolleri ve işlem limitini yönetir.",
  type: 1,
  options: [
    {
      name: "uye-ekle",
      description: "Bir üyeyi güvenli listeye ekler.",
      type: 1,
      options: [
        { name: "kullanici", description: "Eklenecek üye", type: 6, required: true },
      ],
    },
    {
      name: "uye-cikar",
      description: "Bir üyeyi güvenli listeden çıkarır.",
      type: 1,
      options: [
        { name: "kullanici", description: "Çıkarılacak üye", type: 6, required: true },
      ],
    },
    {
      name: "rol-ekle",
      description: "Bir rolü güvenli listeye ekler.",
      type: 1,
      options: [
        { name: "rol", description: "Eklenecek rol", type: 8, required: true },
      ],
    },
    {
      name: "rol-cikar",
      description: "Bir rolü güvenli listeden çıkarır.",
      type: 1,
      options: [
        { name: "rol", description: "Çıkarılacak rol", type: 8, required: true },
      ],
    },
    {
      name: "limit",
      description: "Güvenli listedekiler için saatlik işlem limiti belirler (0 = sınırsız).",
      type: 1,
      options: [
        {
          name: "saatlik-islem",
          description: "Saatlik maksimum işlem sayısı (0-50)",
          type: 4,
          required: true,
          min_value: 0,
          max_value: 50,
        },
      ],
    },
    {
      name: "liste",
      description: "Güvenli listedeki üye ve rolleri gösterir.",
      type: 1,
    },
  ],

  run: async (client, interaction) => {
    const botOwnerId = process.env.OWNER_ID || config.owner;
    if (interaction.user.id !== interaction.guild.ownerId && interaction.user.id !== botOwnerId) {
      return interaction.reply({
        content: "Bu komutu sadece sunucu sahibi kullanabilir.",
        ephemeral: true,
      });
    }

    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const wl = security.getWhitelist(guildId);

    if (sub === "uye-ekle") {
      const user = interaction.options.getUser("kullanici");
      if (!wl.users.includes(user.id)) wl.users.push(user.id);
      security.saveWhitelist(guildId, wl);
      return interaction.reply({
        content: `<@${user.id}> güvenli listeye eklendi.`,
        ephemeral: true,
      });
    }

    if (sub === "uye-cikar") {
      const user = interaction.options.getUser("kullanici");
      wl.users = wl.users.filter((id) => id !== user.id);
      security.saveWhitelist(guildId, wl);
      return interaction.reply({
        content: `<@${user.id}> güvenli listeden çıkarıldı.`,
        ephemeral: true,
      });
    }

    if (sub === "rol-ekle") {
      const role = interaction.options.getRole("rol");
      if (!wl.roles.includes(role.id)) wl.roles.push(role.id);
      security.saveWhitelist(guildId, wl);
      return interaction.reply({
        content: `<@&${role.id}> güvenli listeye eklendi.`,
        ephemeral: true,
      });
    }

    if (sub === "rol-cikar") {
      const role = interaction.options.getRole("rol");
      wl.roles = wl.roles.filter((id) => id !== role.id);
      security.saveWhitelist(guildId, wl);
      return interaction.reply({
        content: `<@&${role.id}> güvenli listeden çıkarıldı.`,
        ephemeral: true,
      });
    }

    if (sub === "limit") {
      const limit = interaction.options.getInteger("saatlik-islem");
      wl.hourlyLimit = limit;
      security.saveWhitelist(guildId, wl);
      return interaction.reply({
        content: limit === 0
          ? "Saatlik işlem limiti kaldırıldı."
          : `Saatlik işlem limiti ${limit} olarak ayarlandı.`,
        ephemeral: true,
      });
    }

    const usersText = wl.users.length ? wl.users.map((id) => `<@${id}>`).join(", ") : "Yok";
    const rolesText = wl.roles.length ? wl.roles.map((id) => `<@&${id}>`).join(", ") : "Yok";
    const limitText = wl.hourlyLimit > 0 ? `Saatte ${wl.hourlyLimit} işlem` : "Sınırsız";

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle("Güvenli Liste")
      .addFields(
        { name: "Üyeler", value: usersText, inline: false },
        { name: "Roller", value: rolesText, inline: false },
        { name: "İşlem limiti", value: limitText, inline: true }
      );
    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
