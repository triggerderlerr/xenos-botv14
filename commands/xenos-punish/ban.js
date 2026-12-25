const { PermissionsBitField, ButtonBuilder, ButtonStyle, ActionRowBuilder } = require("discord.js");
const punishSystem = require("../../utils/helpers/punishSystem");

module.exports = {
  name: "ban",
  description: "Kullanıcıyı Sunucudan Yasaklarsın.",
  type: 1,
  options: [
    {
      name: "kullanıcı",
      description: "Yasaklanacak kullanıcıyı seçin.",
      type: 6,
      required: true,
    },
    {
      name: "sebep",
      description: "Hangi sebepten dolayı yasaklanacak?",
      type: 3,
      required: true,
    },
  ],

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.BanMembers)) {
      return interaction.reply({ content: "Üyeleri Yasakla Yetkin Yok!", ephemeral: true });
    }

    const user = interaction.options.getUser("kullanıcı");
    const reason = interaction.options.getString("sebep");

    if (user.id === interaction.user.id || user.id === client.user.id || user.id === interaction.guild.ownerId) {
      return interaction.reply({ content: "Bu kullanıcıya işlem uygulayamazsın.", ephemeral: true });
    }

    const target =
      interaction.options.getMember("kullanıcı") ||
      (await interaction.guild.members.fetch(user.id).catch(() => null));

    if (target) {
      if (
        interaction.user.id !== interaction.guild.ownerId &&
        target.roles.highest.position >= interaction.member.roles.highest.position
      ) {
        return interaction.reply({ content: "Kendinden üst veya eşit yetkideki bir kullanıcıyı yasaklayamazsın.", ephemeral: true });
      }
      if (!target.bannable) {
        return interaction.reply({ content: "Botun yetkisi bu kullanıcıyı yasaklamak için yetersiz.", ephemeral: true });
      }
    }

    const confirm = new ButtonBuilder()
      .setCustomId("confirm")
      .setLabel("Onayla")
      .setStyle(ButtonStyle.Danger);

    const cancel = new ButtonBuilder()
      .setCustomId("cancel")
      .setLabel("Vazgeç")
      .setStyle(ButtonStyle.Secondary);

    const row = new ActionRowBuilder().addComponents(cancel, confirm);

    const response = await interaction.reply({
      content: `<@${user.id}> isimli üyeyi **${reason}** sebebinden dolayı yasaklamak istediğinize emin misiniz?`,
      components: [row],
      fetchReply: true,
    });

    try {
      const confirmation = await response.awaitMessageComponent({
        filter: (i) => i.user.id === interaction.user.id,
        time: 60000,
      });

      if (confirmation.customId === "confirm") {
        try {
          await interaction.guild.members.ban(user.id, { reason });
          punishSystem.addSicilRecord(interaction.guild.id, user.id, {
            type: "ban",
            reason,
            moderatorId: interaction.user.id,
          });
          await confirmation.update({
            content: `<@${user.id}> isimli üye **${reason}** sebebiyle yasaklandı.`,
            components: [],
          });
        } catch {
          await confirmation.update({
            content: "Kullanıcı yasaklanamadı (yetki yetersiz olabilir).",
            components: [],
          });
        }
      } else {
        await confirmation.update({ content: "İptal edildi.", components: [] });
      }
    } catch {
      await interaction.editReply({ content: "1 dakika içinde onay alınamadı, iptal ediliyor.", components: [] }).catch(() => {});
    }
  },
};
