const { PermissionsBitField } = require("discord.js");

module.exports = {
    name: "emoji-oluştur",
    description: 'Yeni bir emoji ekleyin!',
    type: 1,
    options: [
        {
            name: "url",
            description: "Emoji URL.",
            type: 3,
            required: true
        },
        {
            name: "name",
            description: "Emoji ismi",
            type: 3,
            required: true
        },
    ],
    run: async (client, interaction, args) => {
        if (
            !interaction.member.permissions.has(PermissionsBitField.Flags.ManageEmojisAndStickers) &&
            !interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)
        ) {
            return interaction.reply({ content: "Emojileri ve Çıkartmaları Yönet yetkin yok!", ephemeral: true });
        }

        let URL = interaction.options.getString('url');
        const name = interaction.options.getString('name');

        if (!URL.startsWith('https')) {
            return interaction.reply({ content: "Geçersiz URL. Lütfen geçerli bir URL girin.", ephemeral: true });
        }

        const isAnimated = URL.includes('animated=true');
        URL = URL.split('?')[0];

        if (isAnimated && URL.endsWith('.webp')) {
            URL = URL.replace('.webp', '.gif');
        }

        const emojiType = isAnimated ? "Hareketli" : "Statik";

        await interaction.deferReply();

        try {
            const emoji = await interaction.guild.emojis.create({ attachment: URL, name: name });
            return interaction.editReply({
                content: `Emoji başarıyla oluşturuldu: ${emoji}\nTür: ${emojiType}`,
            });
        } catch (error) {
            console.error(error);
            return interaction.editReply({ content: "Hata: Emoji oluşturulamadı." });
        }
    }
};
