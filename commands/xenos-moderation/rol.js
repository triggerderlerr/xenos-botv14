const { EmbedBuilder, PermissionsBitField } = require("discord.js");

module.exports = {
  name: "rol",
  description: "Rol oluşturur, tekil veya toplu rol verir ve alır.",
  type: 1,
  options: [
    {
      name: "olustur",
      description: "Yeni bir rol oluşturur.",
      type: 1,
      options: [{ name: "isim", description: "Rolün adı", type: 3, required: true }],
    },
    {
      name: "ver",
      description: "Bir üyeye rol verir.",
      type: 1,
      options: [
        { name: "kullanici", description: "Rol verilecek üye", type: 6, required: true },
        { name: "rol", description: "Verilecek rol", type: 8, required: true },
      ],
    },
    {
      name: "al",
      description: "Bir üyeden rol alır.",
      type: 1,
      options: [
        { name: "kullanici", description: "Rol alınacak üye", type: 6, required: true },
        { name: "rol", description: "Alınacak rol", type: 8, required: true },
      ],
    },
    {
      name: "herkese-ver",
      description: "Sunucudaki herkese belirtilen rolü verir.",
      type: 1,
      options: [{ name: "rol", description: "Verilecek rol", type: 8, required: true }],
    },
    {
      name: "herkesten-al",
      description: "Sunucudaki herkesten belirtilen rolü alır.",
      type: 1,
      options: [{ name: "rol", description: "Alınacak rol", type: 8, required: true }],
    },
  ],

  run: async (client, interaction) => {
    const sub = interaction.options.getSubcommand();
    const isGuildOwner = interaction.user.id === interaction.guild.ownerId;
    const isAdmin = interaction.member.permissions.has(PermissionsBitField.Flags.Administrator);

    if (sub === "olustur") {
      if (!isAdmin && !interaction.member.permissions.has(PermissionsBitField.Flags.ManageRoles)) {
        return interaction.reply({ content: "Bu komut için Rolleri Yönet yetkisi gerekiyor.", ephemeral: true });
      }
      const isim = interaction.options.getString("isim").trim().slice(0, 100);
      if (!isim) {
        return interaction.reply({ content: "Geçerli bir rol adı gir.", ephemeral: true });
      }
      try {
        const role = await interaction.guild.roles.create({ name: isim });
        return interaction.reply({ content: `<@&${role.id}> rolü oluşturuldu.` });
      } catch {
        return interaction.reply({ content: "Rol oluşturulurken hata oluştu (yetki yetersiz olabilir).", ephemeral: true });
      }
    }

    const rol = interaction.options.getRole("rol");
    const myHighest = interaction.member.roles.highest;
    const botHighest = interaction.guild.members.me.roles.highest;

    if (rol.id === interaction.guild.id || rol.managed) {
      return interaction.reply({ content: "Bu rol manuel olarak verilemez veya alınamaz.", ephemeral: true });
    }
    if (rol.position >= botHighest.position) {
      return interaction.reply({ content: `<@&${rol.id}> rolü botun en yüksek rolünün üstünde.`, ephemeral: true });
    }
    if (!isGuildOwner && rol.position >= myHighest.position) {
      return interaction.reply({ content: `<@&${rol.id}> rolü kendi en yüksek rolünün üstünde.`, ephemeral: true });
    }

    if (sub === "ver" || sub === "al") {
      if (!isAdmin && !interaction.member.permissions.has(PermissionsBitField.Flags.ManageRoles)) {
        return interaction.reply({ content: "Bu komut için Rolleri Yönet yetkisi gerekiyor.", ephemeral: true });
      }

      const rawUser = interaction.options.getUser("kullanici");
      const target =
        interaction.options.getMember("kullanici") ||
        (await interaction.guild.members.fetch(rawUser.id).catch(() => null));
      if (!target) {
        return interaction.reply({ content: "Kullanıcı sunucuda bulunamadı.", ephemeral: true });
      }

      if (!isGuildOwner && target.id !== interaction.user.id && target.roles.highest.position >= myHighest.position) {
        return interaction.reply({
          content: "Kendinden üst veya eşit yetkideki birinin rollerini düzenleyemezsin.",
          ephemeral: true,
        });
      }

      try {
        if (sub === "al") {
          await target.roles.remove(rol);
          return interaction.reply({ content: `<@${target.id}> kullanıcısından <@&${rol.id}> rolü alındı.` });
        }
        await target.roles.add(rol);
        return interaction.reply({ content: `<@${target.id}> kullanıcısına <@&${rol.id}> rolü verildi.` });
      } catch {
        return interaction.reply({ content: "Rol işlemi sırasında hata oluştu.", ephemeral: true });
      }
    }

    // herkese-ver / herkesten-al
    if (!isAdmin) {
      return interaction.reply({ content: "Toplu rol işlemi için Yönetici yetkisi gerekiyor.", ephemeral: true });
    }

    const adding = sub === "herkese-ver";
    await interaction.reply(adding ? "Roller dağıtılıyor..." : "Roller alınıyor...");

    const members = await interaction.guild.members.fetch();
    let successCount = 0;
    let failureCount = 0;

    for (const member of members.values()) {
      try {
        if (adding) await member.roles.add(rol);
        else await member.roles.remove(rol);
        successCount++;
      } catch {
        failureCount++;
      }
    }

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle("Toplu Rol İşlemi Tamamlandı")
      .setDescription(adding ? `<@&${rol.id}> rolü dağıtıldı.` : `<@&${rol.id}> rolü alındı.`)
      .addFields(
        { name: "Başarılı", value: String(successCount), inline: true },
        { name: "Hatalı", value: String(failureCount), inline: true }
      )
      .setTimestamp();

    return interaction.followUp({ embeds: [embed] });
  },
};
