const db = require("../../utils/database/kv");

module.exports = {
  name: "afk",
  description: "AFK moduna geçer, mesaj yazınca otomatik kapanır.",
  type: 1,
  options: [
    {
      name: "sebep",
      description: "AFK olma sebebin",
      type: 3,
      required: false,
    },
  ],

  run: async (client, interaction) => {
    const rawReason = interaction.options.getString("sebep")?.trim() || "Belirtilmedi";
    const reason = rawReason.slice(0, 200);

    db.delete(`afk_${interaction.user.id}`);
    db.set(`afk_${interaction.guild.id}_${interaction.user.id}`, {
      reason,
      since: Date.now(),
    });

    return interaction.reply({
      content: `AFK moduna geçtin. Sebep: **${reason}**`,
      ephemeral: true,
    });
  },
};
