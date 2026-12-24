const { EmbedBuilder } = require("discord.js");

function formatEmojiList(emojis, maxLen = 1000) {
  if (!emojis.length) return "Yok";
  let result = "";
  let shown = 0;
  for (const emoji of emojis) {
    const entry = `${emoji} \`:${emoji.name}:\``;
    const next = result ? `${result}  ${entry}` : entry;
    if (next.length > maxLen - 30) {
      return `${result}\n…ve ${emojis.length - shown} emoji daha`;
    }
    result = next;
    shown++;
  }
  return result;
}

module.exports = {
  name: "emojiler",
  description: "Sunucudaki emojileri listeler.",
  type: 1,
  options: [],

  run: async (client, interaction) => {
    const emojis = [...interaction.guild.emojis.cache.values()];
    const animated = emojis.filter((e) => e.animated);
    const staticEmojis = emojis.filter((e) => !e.animated);

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle(`${interaction.guild.name} — Emojiler`)
      .addFields(
        { name: `Hareketli (${animated.length})`, value: formatEmojiList(animated), inline: false },
        { name: `Statik (${staticEmojis.length})`, value: formatEmojiList(staticEmojis), inline: false }
      )
      .setFooter({ text: `Toplam: ${emojis.length}` })
      .setTimestamp();

    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
