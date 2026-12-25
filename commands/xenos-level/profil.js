const { AttachmentBuilder } = require("discord.js");
const levelSystem = require("../../utils/helpers/levelSystem");
const economy = require("../../utils/helpers/economy");

module.exports = {
  name: "profil",
  description: "Seviye, mesaj, ses süresi ve coin kartını gösterir.",
  type: 1,
  options: [
    {
      name: "kullanici",
      description: "Kartını görmek istediğin kullanıcı",
      type: 6,
      required: false,
    },
  ],

  run: async (client, interaction) => {
    await interaction.deferReply();

    const user = interaction.options.getUser("kullanici") || interaction.user;
    if (user.bot) {
      return interaction.editReply({ content: "Botlar için seviye kartı tutulmuyor." });
    }

    const member =
      interaction.options.getMember("kullanici") ||
      (await interaction.guild.members.fetch(user.id).catch(() => null)) ||
      { id: user.id, user, displayName: user.globalName || user.username };

    const stats = levelSystem.getUserFullStats(interaction.guild.id, user.id);
    const ranking = levelSystem.getGuildRanking(interaction.guild.id, "level");
    const rankIdx = ranking.findIndex((r) => r.userId === user.id);
    const rank = rankIdx !== -1 ? rankIdx + 1 : ranking.length + 1;
    const coins = economy.getBalance(interaction.guild.id, user.id);

    try {
      const buffer = await levelSystem.renderProfileCard(member, stats, { rank, coins });
      const file = new AttachmentBuilder(buffer, { name: "profil.png" });
      return interaction.editReply({ files: [file] });
    } catch (err) {
      console.error("[PROFIL CARD]", err);
      return interaction.editReply({
        content: `Seviye ${stats.level}, ${stats.xp}/${levelSystem.neededXp(stats.level)} XP, ${stats.messages} mesaj, ${levelSystem.formatDurationTr(stats.voiceMs)}, ${coins} coin.`,
      });
    }
  },
};
