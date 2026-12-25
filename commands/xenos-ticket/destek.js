const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  PermissionsBitField,
} = require("discord.js");
const db = require("../../utils/database/kv");

module.exports = {
  name: "destek",
  description: "Destek talebi kurulumu, paneli, logu ve istatistiklerini yönetir.",
  type: 1,
  options: [
    {
      name: "ayarla",
      description: "Destek yetkili rolünü, kanalını ve kategorisini ayarlar.",
      type: 1,
      options: [
        { name: "yetkili-rol", description: "Destek yetkili rolü", required: true, type: 8 },
        {
          name: "kanal",
          description: "Panelin kurulacağı metin kanalı",
          required: true,
          type: 7,
          channel_types: [0],
        },
        {
          name: "ticket-kategori",
          description: "Ticket kanallarının açılacağı kategori",
          required: true,
          type: 7,
          channel_types: [4],
        },
      ],
    },
    {
      name: "panel",
      description: "Destek talebi açma panelini ayarlı kanala gönderir.",
      type: 1,
    },
    {
      name: "log",
      description: "Destek kayıt (transcript) kanalını açar veya kapatır.",
      type: 1,
      options: [
        {
          name: "islem",
          description: "Destek log durumu",
          type: 3,
          required: true,
          choices: [
            { name: "Aç", value: "aç" },
            { name: "Kapat", value: "kapat" },
          ],
        },
      ],
    },
    {
      name: "istatistik",
      description: "Yetkililerin baktığı ticket sayılarını gösterir.",
      type: 1,
    },
    {
      name: "stat-sifirla",
      description: "Tüm ticket istatistiklerini sıfırlar.",
      type: 1,
    },
    {
      name: "sifirla",
      description: "Destek sistemi kurulum ayarlarını siler.",
      type: 1,
    },
  ],

  run: async (client, interaction) => {
    const sub = interaction.options.getSubcommand();
    const guild = interaction.guild;
    const guildId = guild.id;

    if (sub === "istatistik") {
      return runStats(interaction, guildId);
    }

    if (!interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return interaction.reply({
        content: "Bu komut için Yönetici yetkisi gerekiyor.",
        ephemeral: true,
      });
    }

    if (sub === "ayarla") {
      const rol = interaction.options.getRole("yetkili-rol");
      const kanal = interaction.options.getChannel("kanal");
      const kategori = interaction.options.getChannel("ticket-kategori");

      db.set(`desteksistem_${guildId}`, {
        rol: rol.id,
        kanal: kanal.id,
        kategori: kategori.id,
      });

      return interaction.reply({
        content: `Destek sistemi ayarlandı.\nYetkili rolü: ${rol}\nDestek kanalı: ${kanal}\nKategori: ${kategori}`,
        ephemeral: true,
      });
    }

    if (sub === "panel") {
      const sistem = db.get(`desteksistem_${guildId}`);
      if (!sistem?.rol || !sistem?.kanal || !sistem?.kategori) {
        return interaction.reply({
          content: "Destek sistemi ayarlanmamış. Önce `/destek ayarla` komutunu kullan.",
          ephemeral: true,
        });
      }

      const kanal = guild.channels.cache.get(sistem.kanal);
      if (!kanal?.send) {
        return interaction.reply({ content: "Destek kanalına erişilemiyor.", ephemeral: true });
      }

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("destekbuton")
          .setLabel("Destek Talebi Oluştur")
          .setStyle(ButtonStyle.Primary)
      );

      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setAuthor({
          name: `${guild.name} - Destek`,
          iconURL: guild.iconURL({ dynamic: true }) || undefined,
        })
        .setDescription(
          "Yardım almak için aşağıdaki butona basarak özel destek kanalı açabilirsin. Konunu yazman yeterli, yetkililer dönüş yapacaktır."
        )
        .setTimestamp();

      try {
        await kanal.send({ embeds: [embed], components: [row] });
        return interaction.reply({ content: `Destek paneli gönderildi: ${kanal}`, ephemeral: true });
      } catch (err) {
        console.error("[destek panel]", err.message);
        return interaction.reply({ content: "Mesaj gönderilirken hata oluştu.", ephemeral: true });
      }
    }

    if (sub === "log") {
      const action = interaction.options.getString("islem");
      if (action === "kapat") {
        db.delete(`logchanneldestekgecmisi_${guildId}`);
        return interaction.reply({ content: "Destek log bağlantısı kapatıldı.", ephemeral: true });
      }

      const staffRoleId = db.get(`desteksistem_${guildId}`)?.rol;
      if (!staffRoleId) {
        return interaction.reply({
          content: "Yetkili rolü ayarlanmamış. Önce `/destek ayarla` ile kurulum yap.",
          ephemeral: true,
        });
      }
      const staffRole = guild.roles.cache.get(staffRoleId);
      if (!staffRole) {
        return interaction.reply({
          content: "Ayarlı yetkili rolü bulunamadı.",
          ephemeral: true,
        });
      }

      await interaction.deferReply({ ephemeral: true });

      const privateOverwrites = [
        { id: guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
        {
          id: client.user.id,
          allow: [
            PermissionsBitField.Flags.ViewChannel,
            PermissionsBitField.Flags.SendMessages,
            PermissionsBitField.Flags.EmbedLinks,
          ],
        },
        { id: staffRole.id, allow: [PermissionsBitField.Flags.ViewChannel] },
      ];

      const logCategoryName = "Log Kanalları";
      let logCategory = guild.channels.cache.find(
        (c) => c.name === logCategoryName && c.type === ChannelType.GuildCategory
      );
      if (!logCategory) {
        logCategory = await guild.channels.create({
          name: logCategoryName,
          type: ChannelType.GuildCategory,
          permissionOverwrites: privateOverwrites,
        });
      }

      const channelName = "destek-gecmisi";
      let channel =
        guild.channels.cache.find(
          (c) => c.name === channelName && c.type === ChannelType.GuildText && c.parentId === logCategory.id
        ) || guild.channels.cache.find((c) => c.name === channelName && c.type === ChannelType.GuildText);

      if (!channel) {
        channel = await guild.channels.create({
          name: channelName,
          type: ChannelType.GuildText,
          topic: "Log kanalı: DESTEK GECMISI",
          parent: logCategory.id,
          permissionOverwrites: privateOverwrites,
        });
      }

      db.set(`logchanneldestekgecmisi_${guildId}`, channel.id);
      return interaction.editReply({ content: `Destek log kanalı açıldı: <#${channel.id}>` });
    }

    if (sub === "stat-sifirla") {
      const prefix = `handledTickets_${guildId}_`;
      const entries = db.all().filter((e) => e.id.startsWith(prefix));
      entries.forEach((e) => db.delete(e.id));

      const embed = new EmbedBuilder()
        .setColor("#2B2D31")
        .setTitle("Destek İstatistikleri Sıfırlandı")
        .setDescription(`Toplam ${entries.length} kayıt silindi.`)
        .setTimestamp();
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    // sub === "sifirla"
    const sistem = db.fetch(`desteksistem_${guildId}`);
    if (!sistem) {
      return interaction.reply({
        content: "Destek sistemi zaten ayarlı değil.",
        ephemeral: true,
      });
    }
    db.delete(`desteksistem_${guildId}`);
    return interaction.reply({ content: "Destek sistemi sıfırlandı.", ephemeral: true });
  },
};

async function runStats(interaction, guildId) {
  const prefix = `handledTickets_${guildId}_`;
  const entries = db
    .all()
    .filter((e) => e.id.startsWith(prefix) && Number(e.data) > 0)
    .map((e) => {
      const userId = e.id.slice(prefix.length);
      const member = interaction.guild.members.cache.get(userId);
      return {
        userId,
        tag: member ? member.user.tag : `<@${userId}>`,
        tickets: Number(e.data),
      };
    })
    .sort((a, b) => b.tickets - a.tickets);

  if (entries.length === 0) {
    return interaction.reply({ content: "Henüz hiçbir ticket ile ilgilenilmemiş.", ephemeral: true });
  }

  const usersPerPage = 10;
  const totalPages = Math.ceil(entries.length / usersPerPage);
  let currentPage = 1;
  const top3 = entries.slice(0, 3);

  const getPageEmbed = (page) => {
    const start = (page - 1) * usersPerPage;
    const pageStats = entries.slice(start, start + usersPerPage);

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle("Destek İstatistikleri")
      .setDescription(pageStats.map((s) => `${s.tag}: ${s.tickets} ticket`).join("\n"))
      .setTimestamp()
      .setFooter({ text: `Sayfa ${page}/${totalPages}, ${interaction.guild.name}` })
      .setThumbnail(interaction.guild.iconURL() || null);

    if (top3.length > 0) {
      embed.addFields({
        name: "İlk 3",
        value: top3.map((u, i) => `${i + 1}. ${u.tag} - ${u.tickets} ticket`).join("\n"),
        inline: false,
      });
    }
    return embed;
  };

  const buildRow = (page, disabledAll = false) =>
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("prev_page")
        .setLabel("Geri")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabledAll || page === 1),
      new ButtonBuilder()
        .setCustomId("next_page")
        .setLabel("İleri")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabledAll || page === totalPages)
    );

  const reply = await interaction.reply({
    embeds: [getPageEmbed(currentPage)],
    components: [buildRow(currentPage)],
    fetchReply: true,
  });

  const collector = reply.createMessageComponentCollector({
    filter: (i) =>
      i.user.id === interaction.user.id &&
      (i.customId === "prev_page" || i.customId === "next_page"),
    time: 60000,
  });

  collector.on("collect", async (btn) => {
    if (btn.customId === "next_page" && currentPage < totalPages) currentPage++;
    else if (btn.customId === "prev_page" && currentPage > 1) currentPage--;
    await btn.update({ embeds: [getPageEmbed(currentPage)], components: [buildRow(currentPage)] }).catch(() => {});
  });

  collector.on("end", () => {
    interaction.editReply({ components: [buildRow(currentPage, true)] }).catch(() => {});
  });
}
