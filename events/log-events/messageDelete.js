const db = require("../../utils/database/kv");
const embedBuilder = require("../../utils/helpers/embeds");

module.exports = async (client, message) => {
  if (!message?.guild || !message.author || message.author.bot) return;

  const logdurum = db.get(`logdurum_${message.guild.id}`);
  if (logdurum !== "açık") return;

  const logchannel = db.get(`logchannels_${message.guild.id}`);
  const kanal = message.guild.channels.cache.get(logchannel);
  if (!kanal) return;

  await kanal
    .send({ embeds: [embedBuilder.messageD(client, message)] })
    .catch(() => {});
};
