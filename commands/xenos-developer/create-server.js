const {
  PermissionsBitField,
  ChannelType,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
} = require("discord.js");
const db = require("croxydb");
const config = require("../../utils/constants/config.json");

function extractRoleId(val) {
  if (!val) return null;
  if (typeof val === "string") return val.trim();
  if (typeof val === "object" && typeof val.id === "string") return val.id.trim();
  return null;
}

module.exports = {
  name: "create-server",
  description: "Public bir sunucu kurar!",
  type: 1,

  run: async (client, interaction) => {
    if (interaction.user.id !== config.owner) {
      return interaction.reply({ content: "Bunun için gerekli yetkiniz bulunmuyor!", ephemeral: true });
    }

    const guild = interaction.guild;
    const rawUnreg = extractRoleId(db.fetch(`otorol_${guild.id}`));
    const rawStaff = extractRoleId(db.fetch(`kayityetkili_${guild.id}`));

    if (!rawUnreg) {
      return interaction.reply({ content: "❌ Kayıtsız rol (`otorol`) ayarlanmamış!", ephemeral: true });
    }
    if (!rawStaff) {
      return interaction.reply({ content: "❌ Kayıt yetkili rol (`kayityetkili`) ayarlanmamış!", ephemeral: true });
    }

    // Silme işlemine başlamadan önce rollerin bu sunucuda gerçekten var olduğunu doğrula
    const roles = await guild.roles.fetch();
    const unregRole = roles.get(rawUnreg);
    const staffRole = roles.get(rawStaff);

    if (!unregRole) {
      return interaction.reply({
        content: `❌ Kayıtlı kayıtsız rolü (\`${rawUnreg}\`) bu sunucuda bulunamadı (silinmiş olabilir). Lütfen yeniden ayarlayıp tekrar deneyin.`,
        ephemeral: true,
      });
    }
    if (!staffRole) {
      return interaction.reply({
        content: `❌ Kayıtlı yetkili rolü (\`${rawStaff}\`) bu sunucuda bulunamadı (silinmiş olabilir). Lütfen yeniden ayarlayıp tekrar deneyin.`,
        ephemeral: true,
      });
    }

    const confirm = new ButtonBuilder()
      .setCustomId("confirm")
      .setLabel("Onayla")
      .setStyle(ButtonStyle.Success);

    const cancel = new ButtonBuilder()
      .setCustomId("cancel")
      .setLabel("Vazgeç")
      .setStyle(ButtonStyle.Danger);

    const row = new ActionRowBuilder().addComponents(cancel, confirm);
    const response = await interaction.reply({
      content: "Sunucuyu yeniden kurmak istediğine emin misin?",
      components: [row],
      fetchReply: true,
    });

    let confirmation;
    try {
      confirmation = await response.awaitMessageComponent({
        filter: (i) => i.user.id === interaction.user.id,
        time: 60000,
      });
    } catch {
      return interaction.editReply({ content: "1 dakika içinde onay alınamadı, iptal ediliyor.", components: [] }).catch(() => {});
    }

    if (confirmation.customId === "cancel") {
      return confirmation.update({ content: "İptal Edildi.", components: [] }).catch(() => {});
    }

    await confirmation.update({ content: "⏳ Kanallar temizlenip yeniden oluşturuluyor...", components: [] }).catch(() => {});

    try {
      // Mevcut kanalları temizle
      const existingChannels = await guild.channels.fetch();
      for (const ch of existingChannels.values()) {
        await ch.delete().catch((err) => console.warn(`[create-server] Kanal silinemedi (${ch.name}):`, err.message));
      }

      const everyoneId = guild.id;
      const unregId = unregRole.id;
      const staffId = staffRole.id;

      // INFORMATION
      const information = await guild.channels.create({
        name: "INFORMATION",
        type: ChannelType.GuildCategory,
        permissionOverwrites: [
          { id: everyoneId, allow: [PermissionsBitField.Flags.ViewChannel] },
          { id: unregId, deny: [PermissionsBitField.Flags.ViewChannel] },
        ],
      });
      await Promise.all([
        guild.channels.create({ name: "1881-193∞", type: ChannelType.GuildText, parent: information.id }),
        guild.channels.create({ name: "rules", type: ChannelType.GuildText, parent: information.id }),
        guild.channels.create({ name: "announcements", type: ChannelType.GuildText, parent: information.id }),
        guild.channels.create({ name: "etkinlik-duyuru", type: ChannelType.GuildText, parent: information.id }),
      ]);

      // VOICE CHANNELS
      const voicechannels = await guild.channels.create({
        name: "VOICE CHANNELS",
        type: ChannelType.GuildCategory,
        permissionOverwrites: [
          {
            id: everyoneId,
            allow: [
              PermissionsBitField.Flags.ViewChannel,
              PermissionsBitField.Flags.Connect,
              PermissionsBitField.Flags.Speak,
              PermissionsBitField.Flags.Stream,
              PermissionsBitField.Flags.UseVAD,
            ],
          },
          { id: unregId, deny: [PermissionsBitField.Flags.ViewChannel] },
        ],
      });
      await Promise.all([
        guild.channels.create({ name: "Whiskey Sour", type: ChannelType.GuildVoice, parent: voicechannels.id }),
        guild.channels.create({ name: "Espresso Martini", type: ChannelType.GuildVoice, parent: voicechannels.id }),
        guild.channels.create({ name: "Dark N Stormy", type: ChannelType.GuildVoice, parent: voicechannels.id }),
        guild.channels.create({ name: "Old Fashioned", type: ChannelType.GuildVoice, parent: voicechannels.id }),
      ]);

      // Text Channels
      const textchannels = await guild.channels.create({
        name: "Text Channels",
        type: ChannelType.GuildCategory,
        permissionOverwrites: [
          {
            id: everyoneId,
            allow: [
              PermissionsBitField.Flags.ViewChannel,
              PermissionsBitField.Flags.Connect,
              PermissionsBitField.Flags.Speak,
              PermissionsBitField.Flags.SendMessages,
            ],
          },
          { id: unregId, deny: [PermissionsBitField.Flags.ViewChannel] },
        ],
      });
      await Promise.all([
        guild.channels.create({ name: "server-chat", type: ChannelType.GuildText, parent: textchannels.id }),
        guild.channels.create({
          name: "bot-commands",
          type: ChannelType.GuildText,
          parent: textchannels.id,
          permissionOverwrites: [
            {
              id: everyoneId,
              allow: [
                PermissionsBitField.Flags.UseApplicationCommands,
                PermissionsBitField.Flags.ViewChannel,
                PermissionsBitField.Flags.SendMessages,
              ],
            },
            { id: unregId, deny: [PermissionsBitField.Flags.ViewChannel] },
          ],
        }),
        guild.channels.create({ name: "photo-chat", type: ChannelType.GuildText, parent: textchannels.id }),
        guild.channels.create({ name: "free-games", type: ChannelType.GuildText, parent: textchannels.id }),
      ]);

      // PRIVATE'S
      const privates = await guild.channels.create({
        name: "PRIVATE'S",
        type: ChannelType.GuildCategory,
        permissionOverwrites: [
          {
            id: everyoneId,
            allow: [
              PermissionsBitField.Flags.ViewChannel,
              PermissionsBitField.Flags.Connect,
              PermissionsBitField.Flags.Speak,
              PermissionsBitField.Flags.SendMessages,
              PermissionsBitField.Flags.UseVAD,
            ],
          },
          { id: unregId, deny: [PermissionsBitField.Flags.ViewChannel] },
        ],
      });
      await Promise.all([
        guild.channels.create({ name: "Private¹", type: ChannelType.GuildVoice, parent: privates.id, userLimit: 2 }),
        guild.channels.create({ name: "Private²", type: ChannelType.GuildVoice, parent: privates.id, userLimit: 2 }),
        guild.channels.create({ name: "Private³", type: ChannelType.GuildVoice, parent: privates.id, userLimit: 3 }),
        guild.channels.create({ name: "Private⁴", type: ChannelType.GuildVoice, parent: privates.id, userLimit: 4 }),
      ]);

      // REGISTER
      const register = await guild.channels.create({
        name: "REGISTER",
        type: ChannelType.GuildCategory,
        permissionOverwrites: [
          { id: everyoneId, deny: [PermissionsBitField.Flags.ViewChannel] },
          {
            id: unregId,
            allow: [
              PermissionsBitField.Flags.SendMessages,
              PermissionsBitField.Flags.ViewChannel,
              PermissionsBitField.Flags.Connect,
              PermissionsBitField.Flags.Speak,
            ],
          },
          {
            id: staffId,
            allow: [
              PermissionsBitField.Flags.SendMessages,
              PermissionsBitField.Flags.MuteMembers,
              PermissionsBitField.Flags.DeafenMembers,
              PermissionsBitField.Flags.MoveMembers,
              PermissionsBitField.Flags.Connect,
              PermissionsBitField.Flags.Speak,
              PermissionsBitField.Flags.ViewChannel,
              PermissionsBitField.Flags.ReadMessageHistory,
              PermissionsBitField.Flags.UseApplicationCommands,
            ],
          },
        ],
      });
      await Promise.all([
        guild.channels.create({ name: "register-chat", type: ChannelType.GuildText, parent: register.id }),
        guild.channels.create({ name: "Voice Confirm¹", type: ChannelType.GuildVoice, parent: register.id, userLimit: 4 }),
        guild.channels.create({ name: "Voice Confirm²", type: ChannelType.GuildVoice, parent: register.id, userLimit: 4 }),
        guild.channels.create({ name: "Voice Confirm³", type: ChannelType.GuildVoice, parent: register.id, userLimit: 4 }),
      ]);

      const owner = await guild.fetchOwner().catch(() => null);
      if (owner) {
        await owner.send(`✅ **${guild.name}** sunucusu başarıyla yeniden kuruldu!`).catch(() => {});
      }
    } catch (err) {
      console.error("[create-server]", err);
      const owner = await guild.fetchOwner().catch(() => null);
      if (owner) {
        await owner.send(`❌ Sunucu kurulurken hata oluştu: ${err.message}`).catch(() => {});
      }
    }
  },
};
