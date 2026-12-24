const { PermissionsBitField } = require("discord.js");
const db = require("../../utils/database/kv")
module.exports = {
    name:"forceban",
    description: 'ID ile kullanıcı yasaklarsın!',
    type:1,
    options: [
        {
            name:"id",
            description:"Lütfen bir kullanıcı ID girin!",
            type:3,
            required:true
        },
       
       
    ],
  run: async(client, interaction) => {

    if(!interaction.member.permissions.has(PermissionsBitField.Flags.BanMembers)) return interaction.reply({content: "Üyeleri Yasakla Yetkin Yok!", ephemeral: true})
    const id = interaction.options.getString('id')
    
    if (interaction.guild.ownerId) return interaction.reply({ content: `Sunucu kurucusuna herhangi bir işlem uygulayamazsın!`})
    interaction.guild.members.ban(id).catch(() => {})
    interaction.reply(id+ " IDLI Kullanıcı Başarıyla Yasaklandı!")

}};
