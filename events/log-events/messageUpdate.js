const { EmbedBuilder } = require('discord.js');
const db = require("../../utils/database/kv");
const messages = require('../../utils/constants/messages');
const embedBuilder = require("../../utils/helpers/embeds");

module.exports = async (client, oldMessage, newMessage) => {
  if (!oldMessage?.guild || !newMessage?.guild) return;

  if (db.get(`logdurum_${oldMessage.guild.id}`) !== "açık") return;

  const logchannel = db.get(`logchannels_${oldMessage.guild.id}`);
  const kanal = oldMessage.guild.channels.cache.get(logchannel);
  if (!kanal) return;

  if (newMessage.guild.id !== oldMessage.guild.id) return;
  if (newMessage.author?.bot || !oldMessage.author) return;
  if ((oldMessage.content ?? "") === (newMessage.content ?? "")) return;

  await kanal
    .send({
      embeds: [
        embedBuilder.messageU(client, oldMessage, newMessage),
        embedBuilder.messageUN(client, oldMessage, newMessage),
      ],
    })
    .catch(() => {});
};
