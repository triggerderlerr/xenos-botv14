const tempVoice = require("../../utils/tempVoice");

module.exports = {
  name: "oda",
  description: "Bulunduğun veya sahibi olduğun özel ses odasını yönetir.",
  type: 1,
  options: [
    { name: "kilitle", description: "Odayı kilitler (yalnızca izinli üyeler girebilir).", type: 1 },
    { name: "aç", description: "Oda kilidini açar.", type: 1 },
    { name: "gizle", description: "Odayı kanal listesinden gizler.", type: 1 },
    { name: "göster", description: "Gizli odayı tekrar görünür yapar.", type: 1 },
    {
      name: "isim",
      description: "Oda adını değiştirir (10 dakikada en fazla 2 kez).",
      type: 1,
      options: [
        { name: "ad", description: "Yeni oda adı (2-90 karakter)", type: 3, required: true },
      ],
    },
    {
      name: "limit",
      description: "Oda kişi limitini ayarlar (0 = sınırsız).",
      type: 1,
      options: [
        { name: "sayı", description: "Kişi limiti (0-99)", type: 4, required: true, min_value: 0, max_value: 99 },
      ],
    },
    {
      name: "kalite",
      description: "Oda ses kalitesini (bitrate) ayarlar.",
      type: 1,
      options: [
        {
          name: "kbps",
          description: "Hedef ses kalitesi",
          type: 4,
          required: true,
          choices: [
            { name: "32 kbps", value: 32 },
            { name: "64 kbps", value: 64 },
            { name: "96 kbps", value: 96 },
            { name: "128 kbps", value: 128 },
            { name: "256 kbps", value: 256 },
            { name: "384 kbps", value: 384 },
          ],
        },
      ],
    },
    {
      name: "izin-ver",
      description: "Üyeye özel giriş ve görünüm izni verir.",
      type: 1,
      options: [
        { name: "üye", description: "İzin verilecek üye", type: 6, required: true },
      ],
    },
    {
      name: "izin-kaldır",
      description: "Üyenin özel oda iznini kaldırır.",
      type: 1,
      options: [
        { name: "üye", description: "İzni kaldırılacak üye", type: 6, required: true },
      ],
    },
    {
      name: "engelle",
      description: "Üyeyi odadan engeller ve içerideyse çıkarır.",
      type: 1,
      options: [
        { name: "üye", description: "Engellenecek üye", type: 6, required: true },
      ],
    },
    {
      name: "at",
      description: "Üyenin odadan bağlantısını keser.",
      type: 1,
      options: [
        { name: "üye", description: "Odadan atılacak üye", type: 6, required: true },
      ],
    },
    {
      name: "devret",
      description: "Oda sahipliğini odadaki başka bir üyeye devreder.",
      type: 1,
      options: [
        { name: "üye", description: "Yeni oda sahibi", type: 6, required: true },
      ],
    },
    { name: "sahiplen", description: "Sahibi ayrılmış odayı sahiplenir.", type: 1 },
    { name: "bilgi", description: "Odanın anlık bilgilerini gösterir.", type: 1 },
    { name: "sil", description: "Özel odayı kalıcı olarak siler.", type: 1 },
    { name: "ayarları-sıfırla", description: "Kayıtlı kişisel oda ayarlarını varsayılana sıfırlar.", type: 1 },
  ],

  run: async (client, interaction) => {
    const sub = interaction.options.getSubcommand();
    const { guild, member } = interaction;

    try {
      if (sub === "ayarları-sıfırla") {
        const res = tempVoice.resetUserPrefs(guild.id, member.id);
        return interaction.reply({ content: res.message, ephemeral: true });
      }

      if (sub === "bilgi") {
        const found = tempVoice.resolveMemberRoom(guild, member, { requireManage: false });
        if (!found.ok) return interaction.reply({ content: found.message, ephemeral: true });
        return interaction.reply(tempVoice.buildRoomInfoPayload(guild, member, found.channel, found.room));
      }

      if (sub === "sahiplen") {
        const found = tempVoice.resolveMemberRoom(guild, member, { requireManage: false });
        if (!found.ok) return interaction.reply({ content: found.message, ephemeral: true });
        const res = await tempVoice.claimRoom(guild, found.channel, found.room, member);
        return interaction.reply({ content: res.message, ephemeral: true });
      }

      const found = tempVoice.resolveMemberRoom(guild, member, { requireManage: true });
      if (!found.ok) return interaction.reply({ content: found.message, ephemeral: true });
      const { channel, room } = found;

      if (sub === "kilitle") {
        const res = await tempVoice.setRoomLock(guild, channel, room, true, member.id);
        return interaction.reply({ content: res.message, ephemeral: true });
      }
      if (sub === "aç") {
        const res = await tempVoice.setRoomLock(guild, channel, room, false, member.id);
        return interaction.reply({ content: res.message, ephemeral: true });
      }
      if (sub === "gizle") {
        const res = await tempVoice.setRoomHide(guild, channel, room, true, member.id);
        return interaction.reply({ content: res.message, ephemeral: true });
      }
      if (sub === "göster") {
        const res = await tempVoice.setRoomHide(guild, channel, room, false, member.id);
        return interaction.reply({ content: res.message, ephemeral: true });
      }
      if (sub === "isim") {
        const res = await tempVoice.renameRoom(guild, channel, room, interaction.options.getString("ad"), member.id);
        return interaction.reply({ content: res.message, ephemeral: true });
      }
      if (sub === "limit") {
        const res = await tempVoice.setRoomLimit(guild, channel, room, interaction.options.getInteger("sayı"), member.id);
        return interaction.reply({ content: res.message, ephemeral: true });
      }
      if (sub === "kalite") {
        const res = await tempVoice.setRoomBitrate(guild, channel, room, interaction.options.getInteger("kbps"), member.id);
        return interaction.reply({ content: res.message, ephemeral: true });
      }
      if (sub === "sil") {
        const res = await tempVoice.deleteRoom(guild, channel);
        return interaction.reply({ content: res.message, ephemeral: true }).catch(() => {});
      }

      const rawUser = interaction.options.getUser("üye");
      const target =
        interaction.options.getMember("üye") ||
        (await guild.members.fetch(rawUser.id).catch(() => null));

      if (!target) {
        return interaction.reply({ content: "Seçilen üye sunucuda bulunamadı.", ephemeral: true });
      }

      if (sub === "izin-ver") {
        const res = await tempVoice.permitMember(guild, channel, room, target, "grant", member.id);
        return interaction.reply({ content: res.message, ephemeral: true });
      }
      if (sub === "izin-kaldır") {
        const res = await tempVoice.permitMember(guild, channel, room, target, "revoke", member.id);
        return interaction.reply({ content: res.message, ephemeral: true });
      }
      if (sub === "engelle") {
        const res = await tempVoice.blockMember(guild, channel, room, target, "block", member.id);
        return interaction.reply({ content: res.message, ephemeral: true });
      }
      if (sub === "at") {
        const res = await tempVoice.kickFromRoom(guild, channel, room, target);
        return interaction.reply({ content: res.message, ephemeral: true });
      }
      if (sub === "devret") {
        const res = await tempVoice.transferRoomOwnership(guild, channel, room, target);
        return interaction.reply({ content: res.message, ephemeral: true });
      }
    } catch (err) {
      console.error("[/oda]", err);
      const payload = { content: `❌ İşlem sırasında hata oluştu: ${err.message}`, ephemeral: true };
      if (interaction.deferred || interaction.replied) {
        return interaction.followUp(payload).catch(() => {});
      }
      return interaction.reply(payload).catch(() => {});
    }
  },
};
