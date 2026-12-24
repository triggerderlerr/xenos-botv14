const { PermissionsBitField } = require("discord.js");

module.exports = {
  name: "rol-yönet",
  description: "Bir kullanıcıya rol verir veya alır.",
  type: 1,
  options: [
    {
      name: "kullanıcı",
      description: "Rol verilecek/alınacak kullanıcıyı seçin!",
      type: 6,
      required: true,
    },
    {
      name: "işlem",
      description: "Yapılacak işlemi seçin!",
      type: 3,
      required: true,
      choices: [
        { name: "Ver", value: "ver" },
        { name: "Al", value: "al" },
      ],
    },
    {
      name: "rol",
      description: "Lütfen bir rol etiketle!",
      type: 8,
      required: true,
    },
  ],

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageRoles)) {
      return interaction.reply({ content: "Rolleri Yönet Yetkin Yok!", ephemeral: true });
    }

    const rawUser = interaction.options.getUser("kullanıcı");
    const target =
      interaction.options.getMember("kullanıcı") ||
      (await interaction.guild.members.fetch(rawUser.id).catch(() => null));

    if (!target) {
      return interaction.reply({ content: "Kullanıcı sunucuda bulunamadı.", ephemeral: true });
    }

    const işlem = interaction.options.getString("işlem");
    const rol = interaction.options.getRole("rol");

    if (rol.id === interaction.guild.id || rol.managed) {
      return interaction.reply({ content: "Bu rol manuel olarak verilemez veya alınamaz.", ephemeral: true });
    }

    const isGuildOwner = interaction.user.id === interaction.guild.ownerId;
    const myHighest = interaction.member.roles.highest;
    const botHighest = interaction.guild.members.me.roles.highest;

    if (!isGuildOwner && rol.position >= myHighest.position) {
      return interaction.reply({
        content: `<@&${rol.id}> rolü kendi en yüksek rolünün üstünde! Daha alt bir rol seç.`,
        ephemeral: true,
      });
    }

    if (rol.position >= botHighest.position) {
      return interaction.reply({
        content: `<@&${rol.id}> rolü botun en yüksek rolünün üstünde! Bot bu rolü yönetemez.`,
        ephemeral: true,
      });
    }

    if (!isGuildOwner && target.id !== interaction.user.id && target.roles.highest.position >= myHighest.position) {
      return interaction.reply({
        content: "Kendinden üst ya da eşit yetkideki bir kullanıcının rollerini düzenleyemezsin!",
        ephemeral: true,
      });
    }

    try {
      if (işlem === "al") {
        await target.roles.remove(rol);
        return interaction.reply({ content: `<@${target.id}> kullanıcısından <@&${rol.id}> rolü alındı.` });
      }

      await target.roles.add(rol);
      return interaction.reply({ content: `<@${target.id}> kullanıcısına <@&${rol.id}> rolü verildi.` });
    } catch {
      return interaction.reply({
        content: "Rol işlemi sırasında bir hata oluştu (yetki yetersiz olabilir).",
        ephemeral: true,
      });
    }
  },
};
