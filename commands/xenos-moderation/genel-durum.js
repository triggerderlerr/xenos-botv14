const { EmbedBuilder, PermissionsBitField, ButtonBuilder, ButtonStyle, ActionRowBuilder, ComponentType } = require("discord.js");
const db = require("../../utils/database/kv");

module.exports = {
  name: "genel-durum",
  description: "Genel durumu gösterir.",
  type: 1,
  options: [],
  
  run: async(client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageMessages)) return interaction.reply({ content: "Bunun için gerekli yetkin yok!", ephemeral: true });
    
    let erkek = db.get(`erkek_${interaction.guild.id}`);
    let kadın = db.get(`kadın_${interaction.guild.id}`);
    let üye = db.get(`üye_${interaction.guild.id}`);
    let regstaff = db.get(`kayityetkili_${interaction.guild.id}`);
    let kayıtsız = db.get(`otorol_${interaction.guild.id}`);
    let kayıtsızkanal = db.get(`kayitkanal_${interaction.guild.id}`);
    let kayıtgif = db.get(`kayıtgif_${interaction.guild.id}`);
    let kufur = db.get(`kufurengel_${interaction.guild.id}`);
    let antispam = db.get(`antispam_${interaction.guild.id}`);
    let reklam = db.get(`reklamengel_${interaction.guild.id}`);
    let statkanal1 = db.get(`statkanal1_${interaction.guild.id}`);
    let statkanal2 = db.get(`statkanal2_${interaction.guild.id}`);
    let statkanal3 = db.get(`statkanal3_${interaction.guild.id}`);
    let logdurum = db.get(`logdurum_${interaction.guild.id}`);
    let logkanal = db.get(`logchannels_${interaction.guild.id}`);
    let statsdurum = db.get(`statsdurum_${interaction.guild.id}`);
    let jtc = db.get(`jtcConfig_${interaction.guild.id}`);
    
    const embed = new EmbedBuilder()
      .setTitle(`${interaction.guild.name} - Veritabanı`)
      .setDescription(`**・Kayıt Sistemi ↷**\n
        Erkek Rolü = ${erkek ? `<@&${erkek}>` : "`Ayarlanmamış ❌`"}
        Kadın Rolü = ${kadın ? `<@&${kadın}>` : "`Ayarlanmamış ❌`"}
        Üye Rolü = ${üye ? `<@&${üye}>` : "`Ayarlanmamış ❌`"}
        Kayıt-Yetkili Rolü = ${regstaff ? `<@&${regstaff}>` : "`Ayarlanmamış ❌`"}
        Kayıtsız Rolü = ${kayıtsız ? `<@&${kayıtsız}>` : "`Ayarlanmamış ❌`"}
        Kayıtsız Kanalı = ${kayıtsızkanal ? `<#${kayıtsızkanal}>` : "`Ayarlanmamış ❌`"}
        Kayıt Gif = ${kayıtgif ? `[> Link <](${kayıtgif})` : "`Ayarlanmamış ❌`"}
        Özel Oda (JTC) = ${jtc?.enabled ? `<#${jtc.lobbyChannelId}> ✅` : "`Kapalı ❌`"}
      `)
      .setFooter({ text: `Komutu kullanan: ${interaction.user.tag}`, iconURL: interaction.user.displayAvatarURL({ dynamic: true }) })
      .setColor("#2B2D31")
      .setThumbnail(client.user.displayAvatarURL({ dynamic: true }));
    
    const antiRaid = db.get(`antiRaid_${interaction.guild.id}`);
    const jailCfg = db.get(`jailCfg_${interaction.guild.id}`);
    const wordGameCfg = db.get(`wordGame_${interaction.guild.id}`);
    const inviteCfg = db.get(`inviteCfg_${interaction.guild.id}`);
    const levelCfg = db.get(`levelCfg_${interaction.guild.id}`);

    const embed2 = new EmbedBuilder()
      .setTitle(`${interaction.guild.name} - Veritabanı`)
      .setDescription(`**・Koruma Sistemi ↷**\n
        Küfür Engel = ${kufur === 'açık' ? "`Açık`" : "`Kapalı`"}
        Anti Spam = ${antispam === 'açık' ? "`Açık`" : "`Kapalı`"}
        Link Engel = ${reklam === 'açık' ? "`Açık`" : "`Kapalı`"}
        Anti-Raid = ${antiRaid?.enabled ? "`Açık`" : "`Kapalı`"}
        Karantina Rolü = ${jailCfg?.roleId ? `<@&${jailCfg.roleId}>` : "`Ayarlanmamış`"}
      `)
      .setFooter({ text: `Komutu kullanan: ${interaction.user.tag}`, iconURL: interaction.user.displayAvatarURL({ dynamic: true }) })
      .setColor("#2B2D31")
      .setThumbnail(client.user.displayAvatarURL({ dynamic: true }));
    
    const embed3 = new EmbedBuilder()
      .setTitle(`${interaction.guild.name} - Veritabanı`)
      .setDescription(`**・Stats ve Oyun ↷**\n
        Stats Durum = ${statsdurum === 'açık' ? "`Açık`" : "`Kapalı`"}
        Toplam Üye Kanalı = ${statkanal1 ? `<#${statkanal1}>` : "`Ayarlanmamış`"}
        Toplam Kullanıcı Kanalı = ${statkanal2 ? `<#${statkanal2}>` : "`Ayarlanmamış`"}
        Bot Sayısı Kanalı = ${statkanal3 ? `<#${statkanal3}>` : "`Ayarlanmamış`"}
        Seviye Bildirimi = ${levelCfg?.mode === 'channel' && levelCfg.logChannelId ? `<#${levelCfg.logChannelId}>` : levelCfg?.mode === 'current' ? "`Yazılan kanal`" : "`Kapalı`"}
        Kelime Oyunu = ${wordGameCfg?.enabled && wordGameCfg.channelId ? `<#${wordGameCfg.channelId}>` : "`Kapalı`"}
      `)
      .setFooter({ text: `Komutu kullanan: ${interaction.user.tag}`, iconURL: interaction.user.displayAvatarURL({ dynamic: true }) })
      .setColor("#2B2D31")
      .setThumbnail(client.user.displayAvatarURL({ dynamic: true }));
    
    const gelenGidenKanal = db.get(`gelenGidenKanal_${interaction.guild.id}`);
    const gelenGidenGorsel = db.get(`gelenGidenGorsel_${interaction.guild.id}`) !== false;

    const embed4 = new EmbedBuilder()
      .setTitle(`${interaction.guild.name} - Veritabanı`)
      .setDescription(`**・Log Sistemi ↷**\n
        Log Durum = ${logdurum === 'açık' ? "`Açık`" : "`Kapalı`"}
        Log Kanalı = ${logkanal ? `<#${logkanal}>` : "`Ayarlanmamış`"}
        Gelen-Giden Kanalı = ${gelenGidenKanal ? `<#${gelenGidenKanal}>` : "`Ayarlanmamış`"}
        Görsel Kart = ${gelenGidenGorsel ? "`Açık`" : "`Kapalı`"}
        Davet Kanalı = ${inviteCfg?.channelId ? `<#${inviteCfg.channelId}>` : "`Ayarlanmamış`"}
      `)
      .setFooter({ text: `Komutu kullanan: ${interaction.user.tag}`, iconURL: interaction.user.displayAvatarURL({ dynamic: true }) })
      .setColor("#2B2D31")
      .setThumbnail(client.user.displayAvatarURL({ dynamic: true }));

    const row = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setLabel("Kayıt")
          .setStyle(ButtonStyle.Secondary)
          .setCustomId("gkayıt"),
        new ButtonBuilder()
          .setLabel("Koruma")
          .setStyle(ButtonStyle.Success)
          .setCustomId("gkoruma"),
        new ButtonBuilder()
          .setLabel("Stats")
          .setStyle(ButtonStyle.Primary)
          .setCustomId("gstats"),
        new ButtonBuilder()
          .setLabel("Logs")
          .setStyle(ButtonStyle.Danger)
          .setCustomId("glogs")
      );
    
    const msg = await interaction.reply({ embeds: [embed], components: [row], fetchReply: true });

    const collector = msg.createMessageComponentCollector({
      componentType: ComponentType.Button,
      filter: (i) => i.user.id === interaction.user.id,
      time: 60000,
    });

    collector.on('collect', async (i) => {
      if (i.customId === 'gkayıt') {
        return i.update({ embeds: [embed] }).catch(() => {});
      } else if (i.customId === 'gkoruma') {
        return i.update({ embeds: [embed2] }).catch(() => {});
      } else if (i.customId === 'gstats') {
        return i.update({ embeds: [embed3] }).catch(() => {});
      } else if (i.customId === 'glogs') {
        return i.update({ embeds: [embed4] }).catch(() => {});
      }
    });

    collector.on('end', () => {
      interaction.editReply({ components: [] }).catch(() => {});
    });
  }
};
