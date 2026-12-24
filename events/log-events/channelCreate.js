const { ChannelType, EmbedBuilder } = require("discord.js");
const db = require("../../utils/database/kv");
const { isTempVoiceChannel } = require("../../utils/tempVoice");

module.exports = async (client, channel) => {
  if (!channel?.guild) return;
  if (isTempVoiceChannel(channel.guild.id, channel)) return;
  if (db.get(`logdurum_${channel.guild.id}`) !== "açık") return;

  const logChannelId = db.get(`logchannels_${channel.guild.id}`);
  const logChannel = channel.guild.channels.cache.get(logChannelId);
  if (!logChannel) return;

  const embed = new EmbedBuilder()
    .setColor("#2B2D31")
    .setTitle("Kanal Oluşturuldu")
    .addFields(
      { name: "Kanal", value: `<#${channel.id}> (\`${channel.name}\`)`, inline: true },
      { name: "Tür", value: `${ChannelType[channel.type] || channel.type}`, inline: true },
      { name: "Kategori", value: channel.parent ? channel.parent.name : "Yok", inline: true },
      { name: "Kanal ID", value: channel.id, inline: true }
    )
    .setTimestamp();

  await logChannel.send({ embeds: [embed] }).catch(() => {});
};