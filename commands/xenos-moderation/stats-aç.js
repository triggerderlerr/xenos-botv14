const { PermissionsBitField } = require("discord.js");
const db = require("../../utils/database/kv");

module.exports = {
  name: "stats-ayarla",
  description: "Stats sistemini açıp kapatır ve sayaç kanallarını ayarlar.",
  type: 1,
  options: [
    {
      name: "işlem",
      description: "Stats açılsın mı?",
      choices: [
        { name: "Aç", value: "aç" },
        { name: "Kapat", value: "kapat" },
      ],
      type: 3,
      required: true,
    },
    {
      name: "kanal1",
      description: "Toplam üye sayısı kanalı",
      type: 7,
      required: false,
    },
    {
      name: "kanal2",
      description: "Üye (bot hariç) sayısı kanalı",
      type: 7,
      required: false,
    },
    {
      name: "kanal3",
      description: "Bot sayısı kanalı",
      type: 7,
      required: false,
    },
  ],

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
      return interaction.reply({ content: "Kanalları Yönet Yetkin Yok!", ephemeral: true });
    }

    const guild = interaction.guild;
    const guildId = guild.id;
    const işlem = interaction.options.getString("işlem");

    if (işlem === "kapat") {
      db.set(`statsdurum_${guildId}`, "kapalı");
      return interaction.reply({ content: "Stats sistemi kapatıldı.", ephemeral: true });
    }

    const k1 = interaction.options.getChannel("kanal1");
    const k2 = interaction.options.getChannel("kanal2");
    const k3 = interaction.options.getChannel("kanal3");

    if (k1) db.set(`statkanal1_${guildId}`, k1.id);
    if (k2) db.set(`statkanal2_${guildId}`, k2.id);
    if (k3) db.set(`statkanal3_${guildId}`, k3.id);

    const toplam = db.get(`statkanal1_${guildId}`);
    const uye = db.get(`statkanal2_${guildId}`);
    const bot = db.get(`statkanal3_${guildId}`);

    const chToplam = toplam ? guild.channels.cache.get(toplam) : null;
    const chUye = uye ? guild.channels.cache.get(uye) : null;
    const chBot = bot ? guild.channels.cache.get(bot) : null;

    if (!chToplam && !chUye && !chBot) {
      return interaction.reply({
        content: "Stats sistemini açmak için en az bir sayaç kanalı seçmelisin.",
        ephemeral: true,
      });
    }

    db.set(`statsdurum_${guildId}`, "açık");

    if (chToplam) chToplam.setName(`💜 Toplam ${guild.memberCount}`).catch(() => {});
    if (chUye) chUye.setName(`💜 Üye ${guild.members.cache.filter((m) => m.user && !m.user.bot).size}`).catch(() => {});
    if (chBot) chBot.setName(`🤖 Bot - ${guild.members.cache.filter((m) => m.user && m.user.bot).size}`).catch(() => {});

    const active = [
      chToplam ? `<#${chToplam.id}>` : null,
      chUye ? `<#${chUye.id}>` : null,
      chBot ? `<#${chBot.id}>` : null,
    ].filter(Boolean);

    return interaction.reply({
      content: `Stats sistemi açıldı. Kanallar: ${active.join(", ")}`,
      ephemeral: true,
    });
  },
};
