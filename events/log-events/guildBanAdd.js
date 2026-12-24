const db = require("../../utils/database/kv");
const embedBuilder = require("../../utils/helpers/embeds");

module.exports = async (client, ban) => {
  if (!ban?.guild) return;
  if (db.get(`logdurum_${ban.guild.id}`) !== "açık") return;
  const logchannel = db.get(`logchannels_${ban.guild.id}`);
  const kanal = ban.guild.channels.cache.get(logchannel);
  if (!kanal) return;
  await kanal.send({
    embeds: [embedBuilder.guildBA(client, ban, ban.reason)],
  }).catch(() => {});
};
