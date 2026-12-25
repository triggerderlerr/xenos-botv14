const { ChannelType, EmbedBuilder, PermissionsBitField } = require("discord.js");
const db = require("../../utils/database/kv");

const TOGGLE_CHOICES = [
  { name: "Aç", value: "aç" },
  { name: "Kapat", value: "kapat" },
];

const SIMPLE_TOGGLES = {
  kufur: {
    keyPrefix: "kufurengel_",
    onValue: "açık",
    titleOn: "Küfür Engel Açık",
    descOn: "Küfür içeren mesajlar otomatik engellenecek.",
    titleOff: "Küfür Engel Kapalı",
    descOff: "Küfür engel kapatıldı.",
    perm: "manageMessages",
  },
  reklam: {
    keyPrefix: "reklamengel_",
    onValue: "açık",
    titleOn: "Reklam Engel Açık",
    descOn: "Reklam içeren mesajlar otomatik engellenecek.",
    titleOff: "Reklam Engel Kapalı",
    descOff: "Reklam engel kapatıldı.",
    perm: "manageMessages",
  },
  spam: {
    keyPrefix: "antispam_",
    onValue: "açık",
    titleOn: "Spam Engel Açık",
    descOn: "Spam mesajlar otomatik engellenecek.",
    titleOff: "Spam Engel Kapalı",
    descOff: "Spam engel kapatıldı.",
    perm: "manageMessages",
  },
  kanal: {
    keyPrefix: "channelGuard_",
    onValue: true,
    titleOn: "Kanal Koruma Açık",
    descOn: "Kanal silme, oluşturma, ad ve izin değişiklikleri korunuyor.",
    titleOff: "Kanal Koruma Kapalı",
    descOff: "Kanal koruma kapatıldı.",
    perm: "admin",
  },
  rol: {
    keyPrefix: "roleGuard_",
    onValue: true,
    titleOn: "Rol Koruma Açık",
    descOn: "Yetkisiz silinen roller izin ve renkleriyle yeniden oluşturulur.",
    titleOff: "Rol Koruma Kapalı",
    descOff: "Rol koruma kapatıldı.",
    perm: "admin",
  },
  sunucu: {
    keyPrefix: "serverGuard_",
    onValue: true,
    titleOn: "Sunucu Koruma Açık",
    descOn: "Sunucu adı ve ikon değişiklikleri korunuyor.",
    titleOff: "Sunucu Koruma Kapalı",
    descOff: "Sunucu koruma kapatıldı.",
    perm: "admin",
  },
};

module.exports = {
  name: "koruma",
  description: "Küfür, reklam, spam, log, kanal, rol ve sunucu korumasını yönetir.",
  type: 1,
  options: [
    {
      name: "kufur",
      description: "Küfür engelini açar veya kapatır.",
      type: 1,
      options: [{ name: "islem", description: "Durum", type: 3, required: true, choices: TOGGLE_CHOICES }],
    },
    {
      name: "reklam",
      description: "Reklam engelini açar veya kapatır.",
      type: 1,
      options: [{ name: "islem", description: "Durum", type: 3, required: true, choices: TOGGLE_CHOICES }],
    },
    {
      name: "spam",
      description: "Anti-spam engelini açar veya kapatır.",
      type: 1,
      options: [{ name: "islem", description: "Durum", type: 3, required: true, choices: TOGGLE_CHOICES }],
    },
    {
      name: "log",
      description: "Küfür ve reklam koruma log kanallarını açar veya kapatır.",
      type: 1,
      options: [{ name: "islem", description: "Durum", type: 3, required: true, choices: TOGGLE_CHOICES }],
    },
    {
      name: "kanal",
      description: "Kanal silme, oluşturma ve düzenleme korumasını açar veya kapatır.",
      type: 1,
      options: [{ name: "islem", description: "Durum", type: 3, required: true, choices: TOGGLE_CHOICES }],
    },
    {
      name: "rol",
      description: "Rol silme korumasını açar veya kapatır.",
      type: 1,
      options: [{ name: "islem", description: "Durum", type: 3, required: true, choices: TOGGLE_CHOICES }],
    },
    {
      name: "sunucu",
      description: "Sunucu adı ve ikon korumasını açar veya kapatır.",
      type: 1,
      options: [{ name: "islem", description: "Durum", type: 3, required: true, choices: TOGGLE_CHOICES }],
    },
  ],

  run: async (client, interaction) => {
    const sub = interaction.options.getSubcommand();
    const action = interaction.options.getString("islem");
    const guild = interaction.guild;
    const guildId = guild.id;

    if (sub === "log") {
      if (!interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
        return interaction.reply({ content: "Bu komut için Yönetici yetkisi gerekiyor.", ephemeral: true });
      }

      if (action === "kapat") {
        db.delete(`logchannelantibadword_${guildId}`);
        db.delete(`logchannelantireklam_${guildId}`);
        return interaction.reply({ content: "Koruma log kanalı bağlantıları kapatıldı.", ephemeral: true });
      }

      await interaction.deferReply({ ephemeral: true });

      const privateOverwrites = [
        { id: guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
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

      const logChannels = {};
      for (const name of ["anti-badword", "anti-reklam"]) {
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
        content: `Koruma logları açıldı: <#${logChannels["anti-badword"]}>, <#${logChannels["anti-reklam"]}>`,
      });
    }

    const cfg = SIMPLE_TOGGLES[sub];
    if (!cfg) return;

    const isAdmin = interaction.member.permissions.has(PermissionsBitField.Flags.Administrator);
    if (cfg.perm === "admin" && !isAdmin) {
      return interaction.reply({ content: "Bu komut için Yönetici yetkisi gerekiyor.", ephemeral: true });
    }
    if (cfg.perm === "manageMessages" && !isAdmin && !interaction.member.permissions.has(PermissionsBitField.Flags.ManageMessages)) {
      return interaction.reply({ content: "Bu komut için Mesajları Yönet yetkisi gerekiyor.", ephemeral: true });
    }

    const key = `${cfg.keyPrefix}${guildId}`;
    if (action === "aç") {
      db.set(key, cfg.onValue);
      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setTitle(cfg.titleOn)
        .setDescription(cfg.descOn)
        .setTimestamp();
      return interaction.reply({ embeds: [embed], ephemeral: cfg.perm === "admin" });
    }

    db.delete(key);
    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle(cfg.titleOff)
      .setDescription(cfg.descOff)
      .setTimestamp();
    return interaction.reply({ embeds: [embed], ephemeral: cfg.perm === "admin" });
  },
};
