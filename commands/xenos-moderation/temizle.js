const { PermissionsBitField } = require("discord.js");

module.exports = {
  name: "sil",
  description: "Belirtilen sayıda mesajı sohbetten siler.",
  type: 1,
  options: [
    {
      name: "sayı",
      description: "Silinecek mesaj sayısını girin (1-100 arası).",
      type: 4,
      required: true,
    },
  ],
  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageMessages)) {
      return interaction.reply({
        content: "❌ Bu komutu kullanmak için 'Mesajları Yönet' yetkisine sahip olmalısınız!",
        ephemeral: true,
      });
    }

    const sayi = interaction.options.getInteger("sayı");
    if (sayi < 1 || sayi > 100) {
      return interaction.reply({
        content: "❌ Silinecek mesaj sayısı 1 ile 100 arasında olmalıdır!",
        ephemeral: true,
      });
    }

    await interaction.deferReply({ ephemeral: true });

    try {
      const deletedMessages = await interaction.channel.bulkDelete(sayi, true);
      return interaction.editReply({
        content: `✅ Başarıyla ${deletedMessages.size} adet mesaj silindi.`,
      });
    } catch (error) {
      console.error("Mesaj silinirken bir hata oluştu:", error);
      return interaction.editReply({
        content: "❌ Mesajlar silinirken bir hata oluştu. Lütfen daha sonra tekrar deneyin.",
      });
    }
  },
};