const { EmbedBuilder } = require('discord.js');
const db = require("../../utils/database/kv");
const messages = require('../../utils/constants/messages');
const embedBuilder = require("../../utils/helpers/embeds");

module.exports = async (client, oldEmoji, newEmoji) => {
	if (!newEmoji?.guild) return;
	if (db.get(`logdurum_${newEmoji.guild.id}`) !== 'açık') return;
	const logchannel = db.get(`logchannels_${newEmoji.guild.id}`);
	const kanal = newEmoji.guild.channels.cache.get(logchannel);
	if (!kanal) return;
	await kanal.send({
		embeds: [embedBuilder.emojiU(client, newEmoji, oldEmoji)],
	}).catch(() => {});
};


