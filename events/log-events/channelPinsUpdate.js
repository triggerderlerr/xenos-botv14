const { EmbedBuilder } = require('discord.js');
const db = require("../../utils/database/kv");
const messages = require('../../utils/constants/messages');
const embedBuilder = require("../../utils/helpers/embeds");

module.exports = async (client, channel) => {
	if (!channel?.guild) return;
	if (db.get(`logdurum_${channel.guild.id}`) !== 'açık') return;
	const logchannel = db.get(`logchannels_${channel.guild.id}`);
	const kanal = channel.guild.channels.cache.get(logchannel);
	if (!kanal) return;
	await kanal.send({
		embeds: [embedBuilder.channelP(client, channel)],
	}).catch(() => {});
};
