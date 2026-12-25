const { EmbedBuilder, PermissionsBitField } = require("discord.js");

function formatEmojiList(emojis, maxLen = 1000) {
  if (!emojis.length) return "Yok";
  let result = "";
  let shown = 0;
  for (const emoji of emojis) {
    const entry = `${emoji} \`:${emoji.name}:\``;
    const next = result ? `${result}  ${entry}` : entry;
    if (next.length > maxLen - 30) {
      return `${result}\n...ve ${emojis.length - shown} emoji daha`;
    }
    result = next;
    shown++;
  }
  return result;
}

module.exports = {
  name: "emoji",
  description: "Sunucuya yeni emoji ekler veya mevcut emojileri listeler.",
  type: 1,
  options: [
    {
      name: "ekle",
      description: "URL üzerinden sunucuya yeni emoji ekler.",
      type: 1,
      options: [
        { name: "url", description: "Emoji görsel URL'si (https)", type: 3, required: true },
        { name: "isim", description: "Emoji adı", type: 3, required: true },
      ],
    },
    {
      name: "liste",
      description: "Sunucudaki emojileri listeler.",
      type: 1,
    },
  ],

  run: async (client, interaction) => {
    const sub = interaction.options.getSubcommand();

    if (sub === "liste") {
      const emojis = [...interaction.guild.emojis.cache.values()];
      const animated = emojis.filter((e) => e.animated);
      const staticEmojis = emojis.filter((e) => !e.animated);

      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setTitle(`${interaction.guild.name} - Emojiler`)
        .addFields(
          { name: `Hareketli (${animated.length})`, value: formatEmojiList(animated), inline: false },
          { name: `Statik (${staticEmojis.length})`, value: formatEmojiList(staticEmojis), inline: false }
        )
        .setFooter({ text: `Toplam: ${emojis.length}` })
        .setTimestamp();

      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (
      !interaction.member.permissions.has(PermissionsBitField.Flags.ManageEmojisAndStickers) &&
      !interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)
    ) {
      return interaction.reply({
        content: "Bu komut için Emojileri ve Çıkartmaları Yönet yetkisi gerekiyor.",
        ephemeral: true,
      });
    }

    let url = interaction.options.getString("url").trim();
    const name = interaction.options.getString("isim").trim();

    if (!url.startsWith("https")) {
      return interaction.reply({ content: "Geçersiz URL. https ile başlayan bir link gir.", ephemeral: true });
    }

    const isAnimated = url.includes("animated=true");
    url = url.split("?")[0];
    if (isAnimated && url.endsWith(".webp")) {
      url = url.replace(".webp", ".gif");
    }

    await interaction.deferReply();
    try {
      const emoji = await interaction.guild.emojis.create({ attachment: url, name });
      return interaction.editReply({
        content: `Emoji eklendi: ${emoji} (${isAnimated ? "Hareketli" : "Statik"})`,
      });
    } catch {
      return interaction.editReply({ content: "Emoji eklenemedi." });
    }
  },
};
