const {
  PermissionsBitField,
  ChannelType,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
} = require("discord.js");
const fs = require("fs").promises;
const path = require("path");
const db = require("../../utils/database/kv");
const config = require("../../utils/constants/config.json");

const DEFAULT_ICON_PATH = path.resolve(__dirname, "../../utils/constants/default-server-icon.png");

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
  default_member_permissions: "0",

  run: async (client, interaction) => {
    if (interaction.user.id !== (process.env.OWNER_ID || config.owner)) {
      return interaction.reply({ content: "Bunun için gerekli yetkiniz bulunmuyor!", ephemeral: true });
    }

    const guild = interaction.guild;
    const rawUnreg = extractRoleId(db.fetch(`otorol_${guild.id}`));
    const rawStaff = extractRoleId(db.fetch(`kayityetkili_${guild.id}`));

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
      content: "Sunucuyu yeniden kurmak istediğine emin misin?\n*(Eksik veya silinmiş `Kayıtsız` / `Kayıt Yetkilisi` rolleri varsa otomatik oluşturulup ayarlanacak.)*",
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

    await confirmation.update({ content: "⏳ Roller kontrol ediliyor ve kanallar yeniden oluşturuluyor...", components: [] }).catch(() => {});

    try {
      // Eksik veya silinmiş rolleri ada göre bul, yoksa otomatik oluştur ve DB'ye kaydet
      const roles = await guild.roles.fetch();
      const roleNotes = [];

      const ensureRole = async (dbKey, existingId, defaultName, aliases, color) => {
        if (existingId && roles.has(existingId)) {
          return roles.get(existingId);
        }
        const lowerAliases = new Set([defaultName, ...aliases].map((n) => n.toLowerCase()));
        const byName = [...roles.values()].find((r) => r && r.id !== guild.id && !r.managed && lowerAliases.has(r.name.toLowerCase()));
        if (byName) {
          db.set(dbKey, byName.id);
          roleNotes.push(`• \`${byName.name}\` bulundu ve bağlandı`);
          return byName;
        }
        const created = await guild.roles.create({
          name: defaultName,
          color,
          reason: "Xenos /create-server otomatik rol kurulumu",
        });
        db.set(dbKey, created.id);
        roleNotes.push(`• \`${created.name}\` otomatik oluşturuldu`);
        return created;
      };

      const unregRole = await ensureRole(
        `otorol_${guild.id}`,
        rawUnreg,
        "Kayıtsız",
        ["Kayitsiz", "Unregistered", "Unregistered Member", "Yeni Üye", "New Member", "Kayıt Bekleyen"],
        "#95A5A6"
      );
      const staffRole = await ensureRole(
        `kayityetkili_${guild.id}`,
        rawStaff,
        "Kayıt Yetkilisi",
        ["Kayit Yetkili", "Register Staff", "Kayıt Ekibi", "Kayit Ekibi", "Yetkili Register"],
        "#2ECC71"
      );

      // Varsayılan sunucu adını ayarla
      try {
        await guild.setName("Default Server");
        roleNotes.push("• Sunucu adı `Default Server` olarak ayarlandı");
      } catch (err) {
        console.error("[create-server] setName failed:", err);
        roleNotes.push(`• Sunucu adı ayarlanamadı: ${err.message}`);
      }

      // Varsayılan sunucu ikonunu (utils/constants/default-server-icon.png) otomatik ayarla
      try {
        const iconBuf = await fs.readFile(DEFAULT_ICON_PATH);
        const dataUri = `data:image/png;base64,${iconBuf.toString("base64")}`;
        await guild.setIcon(dataUri);
        roleNotes.push("• Varsayılan sunucu ikonu ayarlandı");
      } catch (err) {
        console.error("[create-server] setIcon failed:", err);
        roleNotes.push(`• Sunucu ikonu ayarlanamadı: ${err.message}`);
      }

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
        const extra = roleNotes.length ? `\n${roleNotes.join("\n")}` : "";
        await owner.send(`✅ **${guild.name}** sunucusu başarıyla yeniden kuruldu!${extra}`).catch(() => {});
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
