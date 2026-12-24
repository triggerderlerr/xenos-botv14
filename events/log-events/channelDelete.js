const db = require("../../utils/database/kv");
const embedBuilder = require("../../utils/helpers/embeds");
const { isTempVoiceChannel } = require("../../utils/tempVoice");

module.exports = async (client, channel) => {
	if (!channel?.guild) return;
	if (isTempVoiceChannel(channel.guild.id, channel)) return;
	if (db.get(`logdurum_${channel.guild.id}`) !== 'açık') return;
	const logchannel = db.get(`logchannels_${channel.guild.id}`);
	const kanal = channel.guild.channels.cache.get(logchannel);
	if (!kanal) return;
	await kanal.send({
		embeds: [embedBuilder.channelD(client, channel)],
	}).catch(() => {});
};
