const { PermissionsBitField } = require("discord.js");
const db = require("../../utils/database/kv");

module.exports = {
  name: "log-kanal",
  description: "Log kanal sistemini açar, kapatır veya kanalını ayarlar.",
  type: 1,
  options: [
    {
      name: "işlem",
      description: "Logları Aç-Kapat",
      choices: [
        { name: "Aç", value: "aç" },
        { name: "Kapat", value: "kapat" },
      ],
      type: 3,
      required: true,
    },
    {
      name: "kanal",
      description: "Logların atılacağı kanalı seçin",
      type: 7,
      required: false,
      channel_types: [0],
    },
  ],

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
      return interaction.reply({ content: "Kanalları Yönet Yetkin Yok!", ephemeral: true });
    }

    const işlem = interaction.options.getString("işlem");
    const guildId = interaction.guild.id;

    if (işlem === "kapat") {
      db.set(`logdurum_${guildId}`, "kapalı");
      return interaction.reply({ content: "Log sistemi kapatıldı.", ephemeral: true });
    }

    const kanal = interaction.options.getChannel("kanal");
    if (kanal) {
      db.set(`logchannels_${guildId}`, kanal.id);
    }

    const activeChId = db.get(`logchannels_${guildId}`);
    if (!activeChId || !interaction.guild.channels.cache.has(activeChId)) {
      return interaction.reply({
        content: "Logları açmak için geçerli bir kanal seçmelisin.",
        ephemeral: true,
      });
    }

    db.set(`logdurum_${guildId}`, "açık");
    return interaction.reply({
      content: `Log sistemi açıldı. Kanal: <#${activeChId}>`,
      ephemeral: true,
    });
  },
};
