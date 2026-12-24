const { EmbedBuilder } = require("discord.js");

function safeCodeBlock(text, maxLen = 1000) {
  const clean = String(text || "(boş)").replace(/```/g, "'''");
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 3)}...` : clean;
}

module.exports = {

  // Event: channelDelete
  channelD: (client, channel) => {
    const channelDelete = new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: `${client.user.username} | Kanal Silindi`,
        iconURL: client.user.displayAvatarURL({ size: 4096 }),
      })
      .setThumbnail(
        "https://cdn.discordapp.com/emojis/1138482145673871400.webp?size=96&quality=lossless"
      )
      .setDescription(
        `:white_check_mark: **#${channel.name}** isimli kanal silindi`
      )
      .addFields(
        { name: `Adı`, value: `${channel.name}`, inline: true },
        { name: `ID`, value: `${channel.id}`, inline: true },
        {
          name: `NSFW`,
          value: `${channel.nsfw ? "Yes :white_check_mark:" : "No :x:"}`,
          inline: true,
        }
      );

    return channelDelete;
  },

  // Event: channelPinsUpdate
  channelP: (client, channel) => {
    var date = Date.now();

    const channelPins = new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: `${client.user.username} | Mesaj Sabitlendi`,
        iconURL: client.user.displayAvatarURL({ size: 4096 }),
      })
      .setThumbnail(
        "https://cdn.discordapp.com/emojis/1138483813694046339.webp?size=96&quality=lossless"
      )
      .setDescription(`:pushpin: Kanala mesaj sabitlendi ya da kaldırıldı`)
      .addFields(
        { name: `Kanal`, value: `<#${channel.id}>`, inline: true },
        { name: `Kanal ID`, value: `${channel.id}`, inline: true },
        { name: `Zaman`, value: `<t:${parseInt(date / 1000)}:R>`, inline: true }
      );

    return channelPins;
  },

  // Event: channelUpdate
  channelUN: (client, newChannel, oldChannel) => {
    var date = Date.now();

    const channelUpdateName = new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: `${client.user.username} | Yeni Kanal Adı`,
        iconURL: client.user.displayAvatarURL({ size: 4096 }),
      })
      .setThumbnail(
        "https://cdn.discordapp.com/emojis/1138482145673871400.webp?size=96&quality=lossless"
      )
      .setDescription(
        [
          `### Kanal Bilgisi:`,
          `Adı: **${newChannel.name}**`,
          `Mention: <#${newChannel.id}>`,
          `ID: **${newChannel.id}**`,
        ].join("\n")
      )
      .addFields(
        { name: `Öncesi`, value: `${oldChannel.name}`, inline: true },
        { name: `Sonrası`, value: `${newChannel.name}`, inline: true },
        { name: `Zaman`, value: `<t:${parseInt(date / 1000)}:R>`, inline: true }
      );

    return channelUpdateName;
  },

  // Event: channelUpdate
  channelUNSFW: (client, newChannel, oldChannel) => {
    const channelNSFW = new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: `${client.user.username} | Kanal Yaş Sınırlaması Güncellendi`,
        iconURL: client.user.displayAvatarURL({ size: 4096 }),
      })
      .setDescription(
        [
          `### Kanal Bilgisi:`,
          `Adı: **${newChannel.name}**`,
          `Mention: <#${newChannel.id}>`,
          `ID: **${newChannel.id}**`,
        ].join("\n")
      )
      .addFields(
        {
          name: `NSFW Önce`,
          value: `${oldChannel.nsfw ? "Etkin :white_check_mark:" : "Kapalı :x:"
            }`,
          inline: true,
        },
        {
          name: `NSFW Sonra`,
          value: `${newChannel.nsfw ? "Etkin :white_check_mark:" : "Kapalı :x:"
            }`,
          inline: true,
        }
      )
      .setTimestamp();

    return channelNSFW;
  },

  // Event: channelUpdate
  channelUP: (client, newChannel, oldChannel) => {
    var date = Date.now();

    const channelUpdateParent = new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: `${client.user.username} | Kanal Kategorisi Değiştirildi`,
        iconURL: client.user.displayAvatarURL({ size: 4096 }),
      })
      .setThumbnail(
        "https://cdn.discordapp.com/emojis/1138488289846890557.webp?size=96&quality=lossless"
      )
      .setDescription(
        [
          `### Kanal Bilgisi:`,
          `Adı: **${newChannel.name}**`,
          `Mention: <#${newChannel.id}>`,
          `ID: **${newChannel.id}**`,
        ].join("\n")
      )
      .addFields(
        {
          name: `Öncesi`,
          value: `${oldChannel.parent || "None :x:"}`,
          inline: true,
        },
        {
          name: `Sonrası`,
          value: `${newChannel.parent || "None :x:"}`,
          inline: true,
        },
        { name: `Zaman`, value: `<t:${parseInt(date / 1000)}:R>`, inline: true }
      );

    return channelUpdateParent;
  },

  // Event: channelUpdate
  channelUT: (client, newChannel, oldChannel) => {
    var date = Date.now();

    const channelUpdateTopic = new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: `${client.user.username} | Kanal Konusu Değişti`,
        iconURL: client.user.displayAvatarURL({ size: 4096 }),
      })
      .setThumbnail(
        "https://cdn.discordapp.com/emojis/1138482145673871400.webp?size=96&quality=lossless"
      )
      .setDescription(
        [
          `### Kanal Bilgisi:`,
          `Adı: **${newChannel.name}**`,
          `Mention: <#${newChannel.id}>`,
          `ID: **${newChannel.id}**`,
        ].join("\n")
      )
      .addFields(
        {
          name: `Öncesi`,
          value: `${oldChannel.topic || `None :x:`}`,
          inline: true,
        },
        {
          name: `Sonrası`,
          value: `${newChannel.topic || `None :x:`}`,
          inline: true,
        },
        { name: `Zaman`, value: `<t:${parseInt(date / 1000)}:R>`, inline: true }
      );

    return channelUpdateTopic;
  },

  // Event: channelUpdate
  channelURPU: (client, newChannel, oldChannel) => {
    var date = Date.now();

    const channelUpdateRatelimitPerUser = new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: `${client.user.username} | Kanal Yavaş Modu Değişti`,
        iconURL: client.user.displayAvatarURL({ size: 4096 }),
      })
      .setThumbnail(
        "https://cdn.discordapp.com/emojis/785483969453883432.webp?size=96&quality=lossless"
      )
      .setDescription(
        [
          `### Kanal Bilgisi:`,
          `Adı: **${newChannel.name}**`,
          `Mention: <#${newChannel.id}>`,
          `ID: **${newChannel.id}**`,
        ].join("\n")
      )
      .addFields(
        {
          name: `Önceki Sayı`,
          value: `${oldChannel.rateLimitPerUser || "Yok :x:"}`,
          inline: true,
        },
        {
          name: `Sonraki Sayı`,
          value: `${newChannel.rateLimitPerUser || "Yok :x:"}`,
          inline: true,
        },
        { name: `Zaman`, value: `<t:${parseInt(date / 1000)}:R>`, inline: true }
      );

    return channelUpdateRatelimitPerUser;
  },

  // Event: emojiCreate
  emojiC: (client, emoji) => {
    var date = Date.now();

    const emojiCreate = new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: `${client.user.username} | Yeni Emoji Eklendi`,
        iconURL: client.user.displayAvatarURL({ size: 4096 }),
      })
      .setThumbnail(emoji.url)
      .addFields(
        { name: `Adı`, value: `${emoji.name}`, inline: false },
        { name: `ID`, value: `${emoji.id}`, inline: false },
        { name: `Zaman`, value: `<t:${parseInt(date / 1000)}:R>`, inline: false }
      );

    return emojiCreate;
  },

  // Event: emojiDelete
  emojiD: (client, emoji) => {
    var date = Date.now();

    const emojiDelete = new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: `${client.user.username} | Emoji Kaldırıldı`,
        iconURL: client.user.displayAvatarURL({ size: 4096 }),
      })
      .setThumbnail(emoji.url)
      .addFields(
        { name: `Adı`, value: `${emoji.name}`, inline: false },
        { name: `ID`, value: `${emoji.id}`, inline: false },
        { name: `Zaman`, value: `<t:${parseInt(date / 1000)}:R>`, inline: false }
      );

    return emojiDelete;
  },

  // Event: emojiUpdate
  emojiU: (client, newEmoji, oldEmoji) => {
    var date = Date.now();

    const emojiUpdate = new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: `${client.user.username} | Emoji Adı Değiştirildi`,
        iconURL: client.user.displayAvatarURL({ size: 4096 }),
      })
      .setThumbnail(newEmoji.url)
      .addFields(
        { name: `Eski Adı`, value: `${oldEmoji.name}`, inline: true },
        { name: `Yeni Adı`, value: `${newEmoji.name}`, inline: true },
        { name: `Zaman`, value: `<t:${parseInt(date / 1000)}:R>`, inline: true }
      );

    return emojiUpdate;
  },

  // Event: guildBanAdd
  guildBA: (client, member, reason) => {
    const guildBanAdd = new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: `${client.user.username} | Kullanıcı Yasaklandı`,
        iconURL: client.user.displayAvatarURL({ size: 4096 }),
      })
      .setThumbnail(
        "https://cdn.discordapp.com/emojis/1117871692803494023.webp?size=96&quality=lossless"
      )
      .setDescription(
        [
          `**${member.user.username}** isimli kullanıcı banlandı`,
          ``,
          `**Adı:** ${member.user.username}`,
          `**ID:** ${member.user.id}`,
        ].join("\n")
      )
      .setFooter({
        text: `Sebep: ${reason || "Belirtilmedi"}`,
        iconURL: member.user.displayAvatarURL({ size: 4096 }),
      })
      .setTimestamp();

    return guildBanAdd;
  },

  // Event: guildBanRemove
  guildBR: (client, member) => {
    const guildBanRemove = new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: `${client.user.username} | Kullanıcının Yasağı Kaldırıldı`,
        iconURL: client.user.displayAvatarURL({ size: 4096 }),
      })
      .setThumbnail(member.user.displayAvatarURL({ size: 4096 }))
      .setDescription(
        [
          `**${member.user.username}** yasağı kaldırıldı`,
          ``,
          `**Adı:** ${member.user.username}`,
          `**ID:** ${member.user.id}`,
        ].join("\n")
      )
      .setTimestamp();

    return guildBanRemove;
  },

  // Event: guildMemberAdd
  guildMA: (client, member) => {
    var date = Date.now();

    const guildMemberAdd = new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: `${client.user.username} | Sunucuya katıldı`,
        iconURL: client.user.displayAvatarURL({ size: 4096 }),
      })
      .setThumbnail(member.user.displayAvatarURL({ size: 4096 }))
      .setDescription([`<@${member.user.id}> sunucuya katıldı`].join("\n"))
      .addFields(
        { name: `Adı`, value: `${member.user.username}`, inline: true },
        { name: `ID`, value: `${member.user.id}`, inline: true },
        { name: `Zaman`, value: `<t:${parseInt(date / 1000)}:R>`, inline: true }
      );

    return guildMemberAdd;
  },

  // Event: Member left
  guildMR: (client, member) => {
    var date = Date.now();
    const username = member.user?.username || member.id;

    const guildMemberRemove = new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: `${client.user.username} | Sunucudan Ayrıldı`,
        iconURL: client.user.displayAvatarURL({ size: 4096 }),
      })
      .setThumbnail(member.user?.displayAvatarURL({ size: 4096 }) || null)
      .setDescription(`**${username}** sunucudan ayrıldı`)
      .addFields(
        { name: `Adı`, value: `${username}`, inline: true },
        { name: `ID`, value: `${member.id}`, inline: true },
        { name: `Zaman`, value: `<t:${parseInt(date / 1000)}:R>`, inline: true }
      );

    return guildMemberRemove;
  },

  // Event: messageDelete
  messageD: (client, message) => {
    var date = Date.now();

    return new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: "Mesaj Silindi",
        iconURL: client.user.displayAvatarURL(),
      })
      .setDescription(`### Mesaj İçeriği\n\`\`\`${safeCodeBlock(message.content)}\`\`\``)
      .addFields(
        { name: "Kullanıcı", value: message.author ? `<@${message.author.id}> (\`${message.author.id}\`)` : "Bilinmiyor", inline: true },
        { name: "Kanal", value: `<#${message.channel.id}>`, inline: true },
        { name: "Zaman", value: `<t:${parseInt(date / 1000)}:R>`, inline: true }
      );
  },

  // Event: messageUpdate (1/2)
  messageU: (client, oldMessage) => {
    return new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: "Mesaj Güncellendi (1/2)",
        iconURL: client.user.displayAvatarURL(),
      })
      .setDescription(`### Önceki İçerik\n\`\`\`${safeCodeBlock(oldMessage.content)}\`\`\``);
  },

  // Event: messageUpdate (2/2)
  messageUN: (client, oldMessage, newMessage) => {
    var date = Date.now();

    return new EmbedBuilder()
      .setColor("#2B2D31")
      .setAuthor({
        name: "Mesaj Güncellendi (2/2)",
        iconURL: client.user.displayAvatarURL(),
      })
      .setDescription(`### Yeni İçerik\n\`\`\`${safeCodeBlock(newMessage.content)}\`\`\``)
      .addFields(
        { name: "Kullanıcı", value: newMessage.author ? `<@${newMessage.author.id}> (\`${newMessage.author.id}\`)` : "Bilinmiyor", inline: true },
        { name: "Kanal", value: `<#${newMessage.channel.id}>`, inline: true },
        { name: "Zaman", value: `<t:${parseInt(date / 1000)}:R>`, inline: true }
      );
  },
};
 