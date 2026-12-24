const { PermissionsBitField, ChannelType } = require("discord.js");
const db = require("../../utils/database/kv");

module.exports = {
  name: "log-sistem",
  description: "Koruma log kanallarını oluşturur veya kapatır.",
  type: 1,
  options: [
    {
      name: "işlem",
      description: "Koruma loglarını Aç-Kapat",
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
      db.delete(`logchannelantibadword_${guildId}`);
      db.delete(`logchannelantireklam_${guildId}`);
      return interaction.reply({ content: "Koruma log kanalı bağlantıları kapatıldı.", ephemeral: true });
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

    const logChannelNames = ["anti-badword", "anti-reklam"];
    const logChannels = {};

    for (const name of logChannelNames) {
      let channel =
        guild.channels.cache.find(
          (c) => c.name === name && c.type === ChannelType.GuildText && c.parentId === logCategory.id
        ) || guild.channels.cache.find((c) => c.name === name && c.type === ChannelType.GuildText);

      if (!channel) {
        channel = await guild.channels.create({
          name,
          type: ChannelType.GuildText,
          topic: `Log kanalı: ${name.replace("-", " ").toUpperCase()}`,
          parent: logCategory.id,
          permissionOverwrites: privateOverwrites,
        });
      }
      logChannels[name] = channel.id;
    }

    db.set(`logchannelantibadword_${guildId}`, logChannels["anti-badword"]);
    db.set(`logchannelantireklam_${guildId}`, logChannels["anti-reklam"]);

    return interaction.editReply({
      content: `Koruma logları aktif edildi: <#${logChannels["anti-badword"]}>, <#${logChannels["anti-reklam"]}>`,
    });
  },
};
