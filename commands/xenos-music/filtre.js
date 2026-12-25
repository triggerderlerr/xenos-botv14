const { EmbedBuilder } = require("discord.js");
const musicManager = require("../../utils/music/MusicManager");

module.exports = {
  name: "filtre",
  description: "Çalan müziğe ffmpeg ses filtresi uygular veya kapatır.",
  type: 1,
  options: [
    {
      name: "efekt",
      description: "Uygulanacak ses efekti",
      type: 3,
      required: true,
      choices: [
        { name: "Kapalı (Normal)", value: "kapali" },
        { name: "Bassboost", value: "bassboost" },
        { name: "Nightcore", value: "nightcore" },
        { name: "Vaporwave", value: "vaporwave" },
        { name: "8D", value: "8d" },
        { name: "Tiz", value: "tiz" },
        { name: "Ses Dengeleyici", value: "dengeleyici" },
      ],
    },
  ],

  run: async (client, interaction) => {
    const voiceChannel = interaction.member.voice?.channel;
    if (!voiceChannel) {
      return interaction.reply({
        content: "Filtre değiştirmek için ses kanalında olman lazım.",
        ephemeral: true,
      });
    }

    const queue = musicManager.getQueue(interaction.guild.id);
    if (!queue || !queue.songs?.length) {
      return interaction.reply({
        content: "Şu anda çalan müzik yok.",
        ephemeral: true,
      });
    }

    if (queue.voiceChannel.id !== voiceChannel.id) {
      return interaction.reply({
        content: `Filtre değiştirmek için botla aynı ses kanalında (<#${queue.voiceChannel.id}>) olman lazım.`,
        ephemeral: true,
      });
    }

    const efekt = interaction.options.getString("efekt");
    await interaction.deferReply();

    const ok = await musicManager.setFilter(interaction.guild.id, efekt);
    if (!ok) {
      return interaction.editReply({ content: "Filtre uygulanamadı." });
    }

    const label = musicManager.FILTER_LABELS[efekt] || "Kapalı";
    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setDescription(
        efekt === "kapali"
          ? "Ses filtresi kapatıldı, şarkı normal şekilde baştan başlatılıyor."
          : `Ses filtresi **${label}** olarak ayarlandı, şarkı yeniden başlatılıyor.`
      );
    return interaction.editReply({ embeds: [embed] });
  },
};
