const { PermissionsBitField, EmbedBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder } = require("discord.js");
const db = require("croxydb");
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

        const getUser = interaction.options.getMember('kullanıcı');
        const getName = interaction.options.getString('isim');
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
        if (types[cinsiyet] === false) return interaction.reply("Bu kayıt türü şu an kapalı!");
        if (cinsiyet === "üye" && !rol) rol = null;
        if (cinsiyet !== "üye" && !rol) return interaction.reply(`${cinsiyet === "kadın" ? "Kadın" : "Erkek"} rolü ayarlanmamış!`);
        if (!kayıtsız) return interaction.reply("Kayıtsız rolü ayarlanmamış!");
        if (!kayıtkanal) return interaction.reply("Kayıt kanalı ayarlanmamış!");

        const roleObj = rol ? interaction.guild.roles.cache.get(rol) : null;
        const kayitsizObj = kayıtsız ? interaction.guild.roles.cache.get(kayıtsız) : null;
        if (cinsiyet !== "üye" && !roleObj) {
            return interaction.reply({ content: `${cinsiyet === "kadın" ? "Kadın" : "Erkek"} rolü sunucuda bulunamadı (silinmiş olabilir)!`, ephemeral: true });
        }
        if (!kayitsizObj) {
            return interaction.reply({ content: "Kayıtsız rolü sunucuda bulunamadı (silinmiş olabilir)!", ephemeral: true });
        }

        if (getUser.roles.highest.position >= interaction.member.roles.highest.position) {
            return interaction.reply({ content: "Kendini ya da kendinden üst yetkilileri kayıt edemezsin!" });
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

        const sonsuz = await register.findWelcomeEmoji(interaction.guild, "infinity");
        
        const embed = new EmbedBuilder()
            .setColor('Random')
            .setThumbnail(cinsiyet === "kadın" ? 
                "https://cdn.discordapp.com/attachments/1188118049887367168/1242067305362358302/Custom-Icon-Design-Flatastic-7-Female.512.png?ex=664c7cd2&is=664b2b52&hm=0bf5486b1664455a5b285ca35804458763bd0b92b89d255b19c3d39b45589114&" : 
                cinsiyet === "üye" ?
                "https://cdn.discordapp.com/attachments/1188118049887367168/1251222509811007568.webp?size=96&quality=lossless" :
                "https://cdn.discordapp.com/attachments/1188118049887367168/1242065418621947975/male-symbol-blue-icon.png?ex=664c7b10&is=664b2990&hm=305860cea743814cda8dd232942cece77d54d5bd4008b21fef90bce43b77a98a&")
            .setDescription(`${sonsuz} ‍ **${interaction.guild.name}** ‍ ${sonsuz}
   
   • Kayıt edilen **kullanıcı**: <@${getUser.id}>\n     
   • Kayıt işleminde **verilen isim**: ${setName}\n
   • Kayıt işleminde **alınan rol**: <@&${kayıtsız}>${roleObj ? `\n   • Kayıt işleminde **verilen rol**: <@&${roleObj.id}>` : ""}${warnings.length ? `\n\n⚠️ ${warnings.join(" | ")}` : ""}
   `)
            .setFooter({ text: `Komutu kullanan yetkili : ${interaction.user.tag}`, iconURL: `${interaction.user.displayAvatarURL({ dynamic: true })}` });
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
