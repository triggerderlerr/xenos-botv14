const { PermissionsBitField, ChannelType } = require("discord.js");
const db = require("../../utils/database/kv");

module.exports = {
  name: "ticket-log",
  description: "Destek kayıt (transcript) kanalını ayarlar veya kapatır.",
  type: 1,
  options: [
    {
      name: "işlem",
      description: "Destek loglarını Aç-Kapat",
      choices: [
        { name: "Aç", value: "aç" },
        { name: "Kapat", value: "kapat" },
      ],
      type: 3,
      required: true,
    },
  ],

  run: async (client, interaction) => {
    const guild = interaction.guild;
    const guildId = guild.id;
    const action = interaction.options.getString("işlem");

    if (!interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return interaction.reply({ content: "Yönetici yetkisine sahip olmalısınız!", ephemeral: true });
    }

    if (action === "kapat") {
      db.delete(`logchanneldestekgecmisi_${guildId}`);
      return interaction.reply({ content: "Destek log bağlantısı kapatıldı.", ephemeral: true });
    }

    const staffRoleId = db.get(`desteksistem_${guildId}`)?.rol;
    if (!staffRoleId) {
      return interaction.reply({
        content: "Staff rolü ayarlanmamış. Lütfen önce `/destek-ayarla` ile kurulum yap!",
        ephemeral: true,
      });
    }

    const staffRole = guild.roles.cache.get(staffRoleId);
    if (!staffRole) {
      return interaction.reply({
        content: "Geçersiz staff rolü. Lütfen doğru bir staff rolü ayarlayın!",
        ephemeral: true,
      });
    }

    await interaction.deferReply({ ephemeral: true });

    const privateOverwrites = [
      {
        id: guild.id,
        deny: [PermissionsBitField.Flags.ViewChannel],
      },
      {
        id: client.user.id,
        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.SendMessages,
          PermissionsBitField.Flags.EmbedLinks,
        ],
      },
      {
        id: staffRole.id,
        allow: [PermissionsBitField.Flags.ViewChannel],
      },
    ];

    const logCategoryName = "Log Kanalları";
    let logCategory = guild.channels.cache.find(
      (c) => c.name === logCategoryName && c.type === ChannelType.GuildCategory
    );

    if (!logCategory) {
      logCategory = await guild.channels.create({
        name: logCategoryName,
        type: ChannelType.GuildCategory,
        permissionOverwrites: privateOverwrites,
      });
    }

    const channelName = "destek-gecmisi";
    let channel =
      guild.channels.cache.find(
        (c) => c.name === channelName && c.type === ChannelType.GuildText && c.parentId === logCategory.id
      ) || guild.channels.cache.find((c) => c.name === channelName && c.type === ChannelType.GuildText);

    if (!channel) {
      channel = await guild.channels.create({
        name: channelName,
        type: ChannelType.GuildText,
        topic: "Log kanalı: DESTEK GECMISI",
        parent: logCategory.id,
        permissionOverwrites: privateOverwrites,
      });
    }

    db.set(`logchanneldestekgecmisi_${guildId}`, channel.id);

    return interaction.editReply({
      content: `Destek log kanalı aktif edildi: <#${channel.id}>`,
    });
  },
};
