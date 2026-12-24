const { PermissionsBitField, EmbedBuilder } = require("discord.js");

module.exports = {
    name: "herkese-rol-ayarla",
    description: "Herkese rol verme veya herkesten rol alma işlemi yapar.",
    type: 1,
    options: [
        {
            name: "işlem",
            description: "Yapılacak işlemi seçin.",
            type: 3, // 3 corresponds to STRING type
            required: true,
            choices: [
                { name: "Ver", value: "ver" },
                { name: "Al", value: "al" },
            ],
        },
        {
            name: "rol",
            description: "Lütfen bir rol etiketle!",
            type: 8, // 8 corresponds to the ROLE type
            required: true,
        },
    ],

    run: async (client, interaction) => {
        // Kullanıcının gerekli yetkiye sahip olup olmadığını kontrol et
        if (!interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
            return interaction.reply({ content: "Bunun için gerekli yetkin yok!", ephemeral: true });
        }

        const işlem = interaction.options.getString("işlem");
        const rol = interaction.options.getRole('rol');

        if (rol.id === interaction.guild.id || rol.managed) {
            return interaction.reply({ content: "Bu rol toplu olarak verilemez veya alınamaz.", ephemeral: true });
        }

        const botHighest = interaction.guild.members.me.roles.highest;
        if (rol.position >= botHighest.position) {
            return interaction.reply({ content: `<@&${rol.id}> rolü bot'un en yüksek rolünün üstünde! Bot bu rolü yönetemez.`, ephemeral: true });
        }
        if (interaction.user.id !== interaction.guild.ownerId && rol.position >= interaction.member.roles.highest.position) {
            return interaction.reply({ content: `<@&${rol.id}> rolü kendi en yüksek rolünün üstünde! Daha alt bir rol seç.`, ephemeral: true });
        }

        let successCount = 0;
        let failureCount = 0;

        await interaction.reply(`${işlem === 'ver' ? "Roller dağıtılıyor..." : "Roller alınıyor..."}`);

        const members = await interaction.guild.members.fetch();

        for (const member of members.values()) {
            try {
                if (işlem === 'ver') {
                    await member.roles.add(rol);
                } else {
                    await member.roles.remove(rol);
                }
                successCount++;
            } catch (error) {
                failureCount++;
                console.error(`Üyeden rol alınırken/verilirken hata: ${error}`);
            }
        }

        const embed = new EmbedBuilder()
            .setColor("#2B2D31")
            .setTitle("Rol İşlemi Tamamlandı")
            .setDescription(`${işlem === 'ver' ? "Roller başarıyla verildi!" : "Roller başarıyla alındı!"}`)
            .addFields(
                { name: "Başarıyla Yapılan İşlem Sayısı", value: `${successCount}`, inline: true },
                { name: "Hata Sayısı", value: `${failureCount}`, inline: true }
            )
            .setTimestamp()
            .setFooter({ text: `Komutu kullanan: ${interaction.user.tag}`, iconURL: interaction.user.displayAvatarURL() });

        // Onay mesajını gönder
        await interaction.followUp({ embeds: [embed] });
    },
};
