const { EmbedBuilder } = require('discord.js');
const db = require("../../utils/database/kv");
const messages = require('../../utils/constants/messages');
const embedBuilder = require("../../utils/helpers/embeds");

module.exports = async (client, emoji) => {
	if (!emoji?.guild) return;
	if (db.get(`logdurum_${emoji.guild.id}`) !== 'açık') return;
	const logchannel = db.get(`logchannels_${emoji.guild.id}`);
	const kanal = emoji.guild.channels.cache.get(logchannel);
	if (!kanal) return;
	await kanal.send({
		embeds: [embedBuilder.emojiC(client, emoji)],
	}).catch(() => {});
};


