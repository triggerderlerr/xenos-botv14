const config = require('../../utils/constants/config.json');

module.exports = {
    name: "leave",
    description: 'Bot\'u sunucudan çıkarır!',
    type: 1,
    default_member_permissions: "0",
    options: [
        {
            name: "id",
            description: "Sunucu ID'si.",
            type: 3,
            required: true
        },
    ],
    run: async (client, interaction) => {
        if (interaction.user.id !== (process.env.OWNER_ID || config.owner)) {
            return interaction.reply({ content: "Bunun için gerekli yetkiniz bulunmuyor!", ephemeral: true });
        }

        const serverID = interaction.options.getString('id');
        const guild = client.guilds.cache.get(serverID);
        if (!guild) {
            return interaction.reply({ content: "Geçersiz sunucu ID'si!", ephemeral: true });
        }

        try {
            const invites = await guild.invites.fetch().catch(() => null);
            if (invites) {
                for (const invite of invites.values()) {
                    await invite.delete().catch(() => {});
                }
            }

            await interaction.reply({ content: `Bot **${guild.name}** (${serverID}) sunucusundan ayrılıyor...`, ephemeral: true });
            await guild.leave();
        } catch (error) {
            console.error(error);
            if (!interaction.replied && !interaction.deferred) {
                return interaction.reply({ content: "Bot sunucudan ayrılırken bir hata oluştu.", ephemeral: true }).catch(() => {});
            }
        }
    }
};
