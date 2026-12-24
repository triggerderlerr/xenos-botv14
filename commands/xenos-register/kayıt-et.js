const { PermissionsBitField, EmbedBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder } = require("discord.js");
const db = require("../../utils/database/kv");
const messages = require('../../utils/constants/messages');
const register = require('../../utils/register-system');

module.exports = {
    name: "kayıt",
    description: 'Kadın veya Erkek kayıt!',
    type: 1,
    options: [
        {
            name: "kullanıcı",
            description: "Rol verilecek kullanıcıyı seçin!",
            type: 6,
            required: true
        },
        {
            name: "cinsiyet",
            description: "Cinsiyet seçin!",
            type: 3,
            choices: [
                { name: "Kadın", value: "kadın" },
                { name: "Erkek", value: "erkek" },
                { name: "Üye", value: "üye" }
            ],
            required: true
        },
        {
            name: "isim",
            description: "Kullanıcının İsmini Gir!",
            type: 3,
            required: true
        }
    ],
    run: async (client, interaction) => {
        const kayıtyetkili = db.get(`kayityetkili_${interaction.guild.id}`);
        
        if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageRoles) && !interaction.member.roles.cache.has(kayıtyetkili)) {
            return interaction.reply({ content: "Bunun için yeterli yetkin yok!", ephemeral: true });
        }

        const rawUser = interaction.options.getUser('kullanıcı');
        const getUser =
            interaction.options.getMember('kullanıcı') ||
            (await interaction.guild.members.fetch(rawUser.id).catch(() => null));
        if (!getUser) {
            return interaction.reply({ content: "Kullanıcı sunucuda bulunamadı.", ephemeral: true });
        }

        const getName = interaction.options.getString('isim').trim();
        if (!getName) {
            return interaction.reply({ content: "Geçerli bir isim girin.", ephemeral: true });
        }
        const cinsiyet = interaction.options.getString('cinsiyet');

        let rol, kayıtsız, kayıtkanal, kayıtgif;

        if (cinsiyet === "kadın") {
            rol = db.fetch(`kadın_${interaction.guild.id}`);
        } else if (cinsiyet === "üye") {
            rol = db.fetch(`üye_${interaction.guild.id}`);
        } else {
            rol = db.fetch(`erkek_${interaction.guild.id}`);
        }

        kayıtsız = db.fetch(`otorol_${interaction.guild.id}`);
        kayıtkanal = db.get(`kayitkanal_${interaction.guild.id}`);
        kayıtgif = db.get(`kayıtgif_${interaction.guild.id}`);

        const types = register.getTypes(interaction.guild.id);
        if (types[cinsiyet] === false) return interaction.reply({ content: "Bu kayıt türü şu an kapalı!", ephemeral: true });
        if (cinsiyet === "üye" && !rol) rol = null;
        if (cinsiyet !== "üye" && !rol) return interaction.reply({ content: `${cinsiyet === "kadın" ? "Kadın" : "Erkek"} rolü ayarlanmamış!`, ephemeral: true });
        if (!kayıtsız) return interaction.reply({ content: "Kayıtsız rolü ayarlanmamış!", ephemeral: true });
        if (!kayıtkanal) return interaction.reply({ content: "Kayıt kanalı ayarlanmamış!", ephemeral: true });

        const roleObj = rol ? interaction.guild.roles.cache.get(rol) : null;
        const kayitsizObj = kayıtsız ? interaction.guild.roles.cache.get(kayıtsız) : null;
        if (cinsiyet !== "üye" && !roleObj) {
            return interaction.reply({ content: `${cinsiyet === "kadın" ? "Kadın" : "Erkek"} rolü sunucuda bulunamadı (silinmiş olabilir)!`, ephemeral: true });
        }
        if (!kayitsizObj) {
            return interaction.reply({ content: "Kayıtsız rolü sunucuda bulunamadı (silinmiş olabilir)!", ephemeral: true });
        }

        if (
            interaction.user.id !== interaction.guild.ownerId &&
            getUser.roles.highest.position >= interaction.member.roles.highest.position
        ) {
            return interaction.reply({ content: "Kendini ya da kendinden üst yetkilileri kayıt edemezsin!", ephemeral: true });
        }

        let setName = getName[0].toUpperCase() + getName.slice(1);
        const warnings = [];

        await getUser.setNickname(setName).catch((e) => warnings.push(`İsim değiştirilemedi: ${e.message}`));
        if (roleObj) {
            try {
                await getUser.roles.add(roleObj);
            } catch (e) {
                return interaction.reply({ content: `❌ Rol verilemedi (@${roleObj.name}): ${e.message}`, ephemeral: true });
            }
        } else if (cinsiyet === "üye" && rol) {
            warnings.push("Kayıtlı üye rolü sunucuda bulunamadı (silinmiş olabilir).");
        }
        await getUser.roles.remove(kayitsizObj).catch((e) => warnings.push(`Kayıtsız rolü alınamadı: ${e.message}`));

        const fields = [
            { name: "Kullanıcı", value: `<@${getUser.id}>`, inline: true },
            { name: "İsim", value: setName, inline: true },
            { name: "Alınan Rol", value: `<@&${kayıtsız}>`, inline: true },
        ];
        if (roleObj) fields.push({ name: "Verilen Rol", value: `<@&${roleObj.id}>`, inline: true });

        const embed = new EmbedBuilder()
            .setColor('#2B2D31')
            .setAuthor({ name: "Kayıt Tamamlandı", iconURL: interaction.guild.iconURL({ dynamic: true }) || undefined })
            .addFields(fields)
            .setFooter({ text: `Yetkili: ${interaction.user.tag}`, iconURL: interaction.user.displayAvatarURL({ dynamic: true }) })
            .setTimestamp();
        if (warnings.length) embed.setDescription(`Uyarı: ${warnings.join(" | ")}`);
        if (kayıtgif) embed.setImage(`${kayıtgif}`);

        // Kayıt sayacı
        const stat = db.get(`kayitstat_${interaction.guild.id}`) || { erkek: 0, kadın: 0, üye: 0, toplam: 0 };
        if (cinsiyet === "kadın") stat.kadın++;
        else if (cinsiyet === "üye") stat.üye++;
        else stat.erkek++;
        stat.toplam++;
        db.set(`kayitstat_${interaction.guild.id}`, stat);

        interaction.reply({ embeds: [embed] });
    }
};
