const { ActivityType } = require("discord.js");
const config = require('../../utils/constants/config.json');

module.exports = {
    name:"oynuyor",
    description: 'Bot\'un aktiflik durumunu değiştirir!',
    type:1,
    default_member_permissions: "0",
    options:[
        {
            name:"yazı",
            description:"Bot\'un aktiflik durumunu değiştirir.",
            type:3,
            required:true
        },
      ],
  run: async(client, interaction, args) => {

    if(interaction.user.id !== (process.env.OWNER_ID || config.owner)) return interaction.reply({content: "Bunun için gerekli yetkiniz bulunmuyor!", ephemeral: true}) 
    
    let URL = interaction.options.getString('yazı')

client.user.setPresence({
  activities: [{ name: URL, type: ActivityType.Playing }],
  status: 'online',
});
    interaction.reply(`Botun Aktifliği Başarıyla ${URL} Olarak Ayarlandı.`)
    
}};