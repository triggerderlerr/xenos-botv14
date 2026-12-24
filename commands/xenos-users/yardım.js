const { EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder } = require("discord.js");
const config = require("../../utils/constants/config.json");

module.exports = {
  name: "yardım",
  description: "Tüm komutları kategorilere göre listeler.",
  type: 1,
  options: [],

  run: async (client, interaction) => {
    const ownerId = process.env.OWNER_ID || config.owner;
    const isBotOwner = interaction.user.id === ownerId;

    const categorizedCommands = {};
    client.slashCommands.forEach((command) => {
      if (
        !isBotOwner &&
        (command.category === "xenos-developer" || String(command.default_member_permissions) === "0")
      ) {
        return;
      }

      const category = (command.category || "Diğer")
        .replace(/^xenos-/i, "")
        .replace(/-/g, " ")
        .replace(/\b\w/g, (char) => char.toUpperCase());

      if (!categorizedCommands[category]) categorizedCommands[category] = [];
      const description = command.description || "Açıklama yok.";
      categorizedCommands[category].push({
        name: `/${command.name}`,
        value: description.length > 120 ? `${description.slice(0, 117)}...` : description,
      });
    });

    const categories = Object.keys(categorizedCommands).sort((a, b) => a.localeCompare(b));
    if (!categories.length) {
      return interaction.reply({ content: "Gösterilecek komut bulunamadı.", ephemeral: true });
    }

    const buildEmbed = (category) => {
      const commands = categorizedCommands[category] || [];
      const text = commands.map((c) => `**${c.name}** — ${c.value}`).join("\n").slice(0, 4000);
      return new EmbedBuilder()
        .setColor("#2B2D31")
        .setTitle(`${category} Komutları`)
        .setDescription(text || "Komut yok.")
        .setFooter({
          text: `${categories.length} kategori • ${commands.length} komut`,
          iconURL: client.user.displayAvatarURL(),
        })
        .setTimestamp();
    };

    const selectMenu = new StringSelectMenuBuilder()
      .setCustomId("help_category_select")
      .setPlaceholder("Bir kategori seç...")
      .addOptions(
        categories.slice(0, 25).map((category) => ({
          label: category,
          value: category,
          description: `${categorizedCommands[category].length} komut`,
        }))
      );

    const row = new ActionRowBuilder().addComponents(selectMenu);

    const reply = await interaction.reply({
      embeds: [buildEmbed(categories[0])],
      components: [row],
      ephemeral: true,
      fetchReply: true,
    });

    const collector = reply.createMessageComponentCollector({
      filter: (i) => i.user.id === interaction.user.id && i.customId === "help_category_select",
      time: 60000,
    });

    collector.on("collect", async (i) => {
      const selectedCategory = i.values[0];
      await i.update({ embeds: [buildEmbed(selectedCategory)], components: [row] }).catch(() => {});
    });

    collector.on("end", () => {
      interaction.editReply({ components: [] }).catch(() => {});
    });
  },
};
