const { PermissionsBitField } = require("discord.js");

module.exports = {
  name: "nuke",
  description: "Kanalı temizler ve aynı ayarlarla yeniden oluşturur.",
  type: 1,
  options: [],

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
      return interaction.reply({ content: "Bu komutu kullanabilmek için **Kanalları Yönet** yetkin yok.", ephemeral: true });
    }

    const kanal = interaction.channel;
    if (!kanal || typeof kanal.clone !== "function") {
      return interaction.reply({ content: "Bu kanal türü yeniden oluşturulamaz.", ephemeral: true });
    }

    if (
      interaction.guild.rulesChannelId === kanal.id ||
      interaction.guild.publicUpdatesChannelId === kanal.id
    ) {
      return interaction.reply({
        content: "Topluluk kuralları veya duyuru güncelleme kanalı silinemez.",
        ephemeral: true,
      });
    }

    await interaction.reply({ content: "Kanal yeniden oluşturuluyor...", ephemeral: true });

    try {
      const pos = kanal.position;
      const cloned = await kanal.clone({ reason: `Nuke: ${interaction.user.tag}` });
      await cloned.setPosition(pos).catch(() => {});
      await kanal.delete(`Nuke: ${interaction.user.tag}`);
      const msg = await cloned.send("Kanal yeniden oluşturuldu.").catch(() => null);
      if (msg) setTimeout(() => msg.delete().catch(() => {}), 3000);
    } catch (err) {
      console.error("[nuke]", err.message);
      await interaction.followUp({
        content: "Kanal yeniden oluşturulurken hata oluştu (yetki yetersiz olabilir).",
        ephemeral: true,
      }).catch(() => {});
    }
  },
};