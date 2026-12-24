const { EmbedBuilder, PermissionsBitField } = require("discord.js");

module.exports = {
  name: "isim",
  description: "Kullanıcının sunucu içi ismini değiştirir.",
  type: 1,
  options: [
    {
      name: "kullanıcı",
      description: "Kullanıcı adı değiştirilecek üye",
      type: 6,
      required: true,
    },
    {
      name: "isim",
      description: "Yeni isim",
      type: 3,
      required: true,
    },
    {
      name: "yaş",
      description: "Yaş (opsiyonel)",
      type: 4,
      required: false,
      min_value: 7,
      max_value: 99,
    },
  ],

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageNicknames)) {
      return interaction.reply({ content: "Bunun için **İsimleri Yönet** yetkin yok!", ephemeral: true });
    }

    const rawUser = interaction.options.getUser("kullanıcı");
    const target =
      interaction.options.getMember("kullanıcı") ||
      (await interaction.guild.members.fetch(rawUser.id).catch(() => null));

    if (!target) {
      return interaction.reply({ content: "Kullanıcı sunucuda bulunamadı.", ephemeral: true });
    }

    if (target.id === interaction.guild.ownerId) {
      return interaction.reply({ content: "Sunucu sahibinin ismi bot tarafından değiştirilemez.", ephemeral: true });
    }

    if (
      interaction.user.id !== interaction.guild.ownerId &&
      target.id !== interaction.user.id &&
      target.roles.highest.position >= interaction.member.roles.highest.position
    ) {
      return interaction.reply({
        content: "Kendinden üst veya eşit yetkideki bir kullanıcının ismini değiştiremezsin.",
        ephemeral: true,
      });
    }

    if (!target.manageable) {
      return interaction.reply({
        content: "Botun yetkisi bu kullanıcının ismini değiştirmek için yetersiz.",
        ephemeral: true,
      });
    }

    const rawName = interaction.options.getString("isim").trim();
    if (!rawName) {
      return interaction.reply({ content: "Geçerli bir isim girmelisin.", ephemeral: true });
    }

    const age = interaction.options.getInteger("yaş");
    const formattedName = rawName[0].toUpperCase() + rawName.slice(1);
    const newNick = (age ? `${formattedName} [${age}]` : formattedName).slice(0, 32);

    try {
      await target.setNickname(newNick);
    } catch {
      return interaction.reply({ content: "İsim değiştirilirken bir hata oluştu.", ephemeral: true });
    }

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle("İsim Değiştirildi")
      .setDescription(`<@${target.id}> kullanıcısının adı **${newNick}** olarak güncellendi.`)
      .setFooter({
        text: `Yetkili: ${interaction.user.tag}`,
        iconURL: interaction.user.displayAvatarURL(),
      })
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  },
};