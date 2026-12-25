const musicManager = require("../../utils/music/MusicManager");

module.exports = {
  name: "kuyruk",
  description: "Müzik sırasını sayfalı gösterir, karıştırır veya düzenler.",
  type: 1,
  options: [
    {
      name: "liste",
      description: "Sıradaki şarkıları listeler.",
      type: 1,
      options: [
        { name: "sayfa", description: "Sayfa numarası", type: 4, required: false, min_value: 1 },
      ],
    },
    {
      name: "sil",
      description: "Sıradaki bir şarkıyı numarasına göre çıkarır.",
      type: 1,
      options: [
        { name: "sira", description: "Kaldırılacak şarkının sıra numarası", type: 4, required: true, min_value: 1 },
      ],
    },
    {
      name: "karistir",
      description: "Sıradaki şarkıları rastgele karıştırır.",
      type: 1,
    },
    {
      name: "temizle",
      description: "Çalan şarkı hariç sıradaki tüm şarkıları siler.",
      type: 1,
    },
    {
      name: "dongu",
      description: "Tek şarkı döngüsünü açıp kapatır.",
      type: 1,
    },
  ],

  run: async (client, interaction) => {
    const sub = interaction.options.getSubcommand();
    const queue = musicManager.getQueue(interaction.guild.id);

    if (!queue || !queue.songs?.length) {
      return interaction.reply({
        content: "Şu anda çalan müzik yok.",
        ephemeral: true,
      });
    }

    if (sub === "liste") {
      const page = interaction.options.getInteger("sayfa") || 1;
      const embed = musicManager.getQueuePageEmbed(interaction.guild.id, page);
      return interaction.reply({ embeds: [embed] });
    }

    const voiceChannel = interaction.member.voice?.channel;
    if (!voiceChannel || queue.voiceChannel.id !== voiceChannel.id) {
      return interaction.reply({
        content: `Bu komut için botla aynı ses kanalında (<#${queue.voiceChannel.id}>) olman lazım.`,
        ephemeral: true,
      });
    }

    if (sub === "sil") {
      const pos = interaction.options.getInteger("sira");
      const removed = musicManager.removeQueueItem(interaction.guild.id, pos);
      if (!removed) {
        return interaction.reply({
          content: "Bu sıra numarasında şarkı yok.",
          ephemeral: true,
        });
      }
      return interaction.reply({
        content: `Sıradan çıkarıldı: **${removed.title}**`,
      });
    }

    if (sub === "karistir") {
      const count = musicManager.shuffleQueue(interaction.guild.id);
      if (count < 2) {
        return interaction.reply({
          content: "Karıştırmak için sırada en az 2 şarkı olmalı.",
          ephemeral: true,
        });
      }
      return interaction.reply({ content: `Sıradaki ${count} şarkı karıştırıldı.` });
    }

    if (sub === "temizle") {
      const removedCount = musicManager.clearUpcoming(interaction.guild.id);
      return interaction.reply({
        content: removedCount > 0
          ? `Sıradaki ${removedCount} şarkı silindi.`
          : "Sırada silinecek şarkı yok.",
      });
    }

    // sub === "dongu"
    const loopState = musicManager.toggleLoop(interaction.guild.id);
    await musicManager.refreshNowPlayingMessage(interaction.guild.id);
    return interaction.reply({
      content: loopState ? "Döngü açıldı." : "Döngü kapatıldı.",
    });
  },
};
