const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  EmbedBuilder,
  ModalBuilder,
  PermissionsBitField,
  RoleSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require("discord.js");
const db = require("../database/kv");
const security = require("./security");
const inviteTracker = require("./inviteTracker");
const freeGames = require("./freeGames");
const welcomeCard = require("./welcomeCard");

const PANELS = ["koruma", "log", "destek", "ucretsiz", "indirim", "otorol"];

const TOGGLE_DEFS = {
  kufur: { key: "kufurengel_", on: "açık", off: null, panel: "koruma", adminOnly: false },
  reklam: { key: "reklamengel_", on: "açık", off: null, panel: "koruma", adminOnly: false },
  spam: { key: "antispam_", on: "açık", off: null, panel: "koruma", adminOnly: false },
  kanal: { key: "channelGuard_", on: true, off: null, panel: "koruma", adminOnly: true },
  rol: { key: "roleGuard_", on: true, off: null, panel: "koruma", adminOnly: true },
  sunucu: { key: "serverGuard_", on: true, off: null, panel: "koruma", adminOnly: true },
  logdurum: { key: "logdurum_", on: "açık", off: "kapalı", panel: "log", adminOnly: false },
  gorsel: { key: "gelenGidenGorsel_", on: true, off: false, defaultOn: true, panel: "log", adminOnly: false },
};

function isToggleOn(guildId, name) {
  const def = TOGGLE_DEFS[name];
  if (!def) return false;
  const val = db.get(`${def.key}${guildId}`);
  if (val === undefined && def.defaultOn) return true;
  return val === def.on;
}

function flipToggle(guildId, name) {
  const def = TOGGLE_DEFS[name];
  if (!def) return false;
  const nowOn = isToggleOn(guildId, name);
  const key = `${def.key}${guildId}`;
  if (nowOn) {
    if (def.off === null) db.delete(key);
    else db.set(key, def.off);
    return false;
  }
  db.set(key, def.on);
  return true;
}

function fmtState(on) {
  return on ? "Açık" : "Kapalı";
}

function fmtChannel(guild, id) {
  if (!id) return "Ayarlanmadı";
  return guild.channels.cache.has(id) ? `<#${id}>` : "Silinmiş kanal";
}

function fmtRole(guild, id) {
  if (!id) return "Ayarlanmadı";
  return guild.roles.cache.has(id) ? `<@&${id}>` : "Silinmiş rol";
}

function toggleBtn(id, label, on) {
  return new ButtonBuilder()
    .setCustomId(`cfgp_tog_${id}`)
    .setLabel(`${label}: ${on ? "Açık" : "Kapalı"}`)
    .setStyle(on ? ButtonStyle.Success : ButtonStyle.Secondary);
}

function renderPanel(guild, panel) {
  const guildId = guild.id;

  if (panel === "koruma") {
    const kufur = isToggleOn(guildId, "kufur");
    const reklam = isToggleOn(guildId, "reklam");
    const spam = isToggleOn(guildId, "spam");
    const kanal = isToggleOn(guildId, "kanal");
    const rol = isToggleOn(guildId, "rol");
    const sunucu = isToggleOn(guildId, "sunucu");
    const raid = security.getAntiRaidConfig(guildId);
    const badwordLog = db.get(`logchannelantibadword_${guildId}`);
    const reklamLog = db.get(`logchannelantireklam_${guildId}`);
    const guardLogOn = Boolean(badwordLog || reklamLog);

    const actionLabels = { kick: "At (Kick)", ban: "Yasakla (Ban)", jail: "Karantina (Jail)" };

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle(`${guild.name} - Koruma Ayarları`)
      .setDescription("Koruma filtrelerini ve anti-raid ayarlarını butonlarla yönetebilirsin.")
      .addFields(
        { name: "Küfür Engel", value: fmtState(kufur), inline: true },
        { name: "Reklam Engel", value: fmtState(reklam), inline: true },
        { name: "Anti-Spam", value: fmtState(spam), inline: true },
        { name: "Kanal Koruma", value: fmtState(kanal), inline: true },
        { name: "Rol Koruma", value: fmtState(rol), inline: true },
        { name: "Sunucu Koruma", value: fmtState(sunucu), inline: true },
        { name: "Koruma Logları", value: guardLogOn ? `${fmtChannel(guild, badwordLog)} / ${fmtChannel(guild, reklamLog)}` : "Kapalı", inline: true },
        {
          name: "Anti-Raid",
          value: raid.enabled
            ? `Açık (${raid.windowSec}sn / ${raid.threshold} giriş, ${actionLabels[raid.action] || raid.action})`
            : "Kapalı",
          inline: true,
        },
        {
          name: "Yeni Hesap Sınırı",
          value: raid.minAccountDays > 0 ? `${raid.minAccountDays} gün` : "Kapalı",
          inline: true,
        },
        { name: "Raid Log Kanalı", value: fmtChannel(guild, raid.logChannelId), inline: true }
      );

    const rows = [
      new ActionRowBuilder().addComponents(
        toggleBtn("kufur", "Küfür", kufur),
        toggleBtn("reklam", "Reklam", reklam),
        toggleBtn("spam", "Spam", spam),
        toggleBtn("kanal", "Kanal", kanal),
        toggleBtn("rol", "Rol", rol)
      ),
      new ActionRowBuilder().addComponents(
        toggleBtn("sunucu", "Sunucu", sunucu),
        toggleBtn("antiraid", "Anti-Raid", raid.enabled),
        new ButtonBuilder()
          .setCustomId("cfgp_btn_guardlog")
          .setLabel(`Koruma Logu: ${guardLogOn ? "Açık" : "Kapalı"}`)
          .setStyle(guardLogOn ? ButtonStyle.Success : ButtonStyle.Secondary)
      ),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("cfgp_btn_raidaction_kick")
          .setLabel("Raid: Kick")
          .setStyle(raid.action === "kick" ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId("cfgp_btn_raidaction_ban")
          .setLabel("Raid: Ban")
          .setStyle(raid.action === "ban" ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId("cfgp_btn_raidaction_jail")
          .setLabel("Raid: Jail")
          .setStyle(raid.action === "jail" ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId("cfgp_btn_raidthresh")
          .setLabel(`Sınır: ${raid.threshold}/${raid.windowSec}sn`)
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId("cfgp_btn_raidage")
          .setLabel(raid.minAccountDays > 0 ? `Hesap: ${raid.minAccountDays}g` : "Hesap: Kapalı")
          .setStyle(ButtonStyle.Secondary)
      ),
      new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("cfgp_selch_raidlog")
          .setPlaceholder("Anti-Raid log kanalını seç")
          .setChannelTypes(ChannelType.GuildText)
      ),
    ];

    return { embeds: [embed], components: rows };
  }

  if (panel === "log") {
    const logOn = isToggleOn(guildId, "logdurum");
    const logCh = db.get(`logchannels_${guildId}`);
    const jlCh = db.get(`gelenGidenKanal_${guildId}`);
    const gorselOn = isToggleOn(guildId, "gorsel");
    const bgUrl = db.get(`gelenGidenBg_${guildId}`);
    const invCfg = inviteTracker.getInviteConfig(guildId);

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle(`${guild.name} - Log ve Karşılama`)
      .setDescription("Genel log, gelen-giden kartı ve davet log kanallarını buradan ayarlayabilirsin.")
      .addFields(
        { name: "Genel Log", value: `${fmtState(logOn)} (${fmtChannel(guild, logCh)})`, inline: true },
        { name: "Gelen-Giden", value: fmtChannel(guild, jlCh), inline: true },
        { name: "Davet Logu", value: fmtChannel(guild, invCfg.channelId), inline: true },
        { name: "Görsel Kart", value: fmtState(gorselOn), inline: true },
        { name: "Arka Plan", value: bgUrl ? "Özel link ayarlı" : "Varsayılan", inline: true }
      );

    const rows = [
      new ActionRowBuilder().addComponents(
        toggleBtn("logdurum", "Log", logOn),
        toggleBtn("gorsel", "Görsel Kart", gorselOn),
        new ButtonBuilder()
          .setCustomId("cfgp_modal_bg")
          .setLabel("Arka Plan Linki")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId("cfgp_btn_bgreset")
          .setLabel("Varsayılana Dön")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId("cfgp_btn_jltest")
          .setLabel("Kart Test Et")
          .setStyle(ButtonStyle.Secondary)
      ),
      new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("cfgp_selch_log")
          .setPlaceholder("Genel log kanalını seç")
          .setChannelTypes(ChannelType.GuildText)
      ),
      new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("cfgp_selch_jl")
          .setPlaceholder("Gelen-giden kanalını seç")
          .setChannelTypes(ChannelType.GuildText)
      ),
      new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("cfgp_selch_inv")
          .setPlaceholder("Davet log kanalını seç")
          .setChannelTypes(ChannelType.GuildText)
      ),
    ];

    return { embeds: [embed], components: rows };
  }

  if (panel === "destek") {
    const sistem = db.get(`desteksistem_${guildId}`) || {};
    const ticketLog = db.get(`logchanneldestekgecmisi_${guildId}`);

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle(`${guild.name} - Destek Sistemi`)
      .setDescription("Yetkili rolü, panel kanalı ve ticket kategorisini seçip paneli gönderebilirsin.")
      .addFields(
        { name: "Yetkili Rolü", value: fmtRole(guild, sistem.rol), inline: true },
        { name: "Panel Kanalı", value: fmtChannel(guild, sistem.kanal), inline: true },
        { name: "Ticket Kategorisi", value: fmtChannel(guild, sistem.kategori), inline: true },
        { name: "Destek Logu", value: ticketLog ? fmtChannel(guild, ticketLog) : "Kapalı", inline: true }
      );

    const rows = [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("cfgp_btn_ticketpanel")
          .setLabel("Paneli Gönder")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId("cfgp_btn_ticketlog")
          .setLabel(`Log: ${ticketLog ? "Açık" : "Kapalı"}`)
          .setStyle(ticketLog ? ButtonStyle.Success : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId("cfgp_btn_ticketstats")
          .setLabel("İstatistikler")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId("cfgp_btn_ticketstatreset")
          .setLabel("İstatistiği Sıfırla")
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId("cfgp_btn_ticketreset")
          .setLabel("Ayarları Sıfırla")
          .setStyle(ButtonStyle.Danger)
      ),
      new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId("cfgp_selrole_ticket")
          .setPlaceholder("Destek yetkili rolünü seç")
      ),
      new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("cfgp_selch_ticket")
          .setPlaceholder("Destek panel kanalını seç")
          .setChannelTypes(ChannelType.GuildText)
      ),
      new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("cfgp_selch_ticketcat")
          .setPlaceholder("Ticket kategorisini seç")
          .setChannelTypes(ChannelType.GuildCategory)
      ),
    ];

    return { embeds: [embed], components: rows };
  }

  if (panel === "ucretsiz") {
    const fgCfg = freeGames.getConfig(guildId);

    const embed = new EmbedBuilder()
      .setColor("#10B981")
      .setTitle(`${guild.name} - Ücretsiz Oyun Takibi`)
      .setDescription("Epic Games ve Steam ücretsiz oyun bildirimlerini bu panelden yönetebilirsin.")
      .addFields(
        { name: "Durum", value: fmtState(fgCfg.enabled), inline: true },
        { name: "Bildirim Kanalı", value: fmtChannel(guild, fgCfg.channelId), inline: true },
        { name: "Bildirim Rolü", value: fmtRole(guild, fgCfg.roleId), inline: true },
        { name: "Epic Games", value: fmtState(fgCfg.epic), inline: true },
        { name: "Steam Ücretsiz", value: fmtState(fgCfg.steamFree), inline: true }
      );

    const rows = [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("cfgp_nav_ucretsiz")
          .setLabel("Ücretsiz Oyunlar")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId("cfgp_nav_indirim")
          .setLabel("İndirimler")
          .setStyle(ButtonStyle.Secondary)
      ),
      new ActionRowBuilder().addComponents(
        toggleBtn("freegames", "Takip", fgCfg.enabled),
        toggleBtn("epic", "Epic", fgCfg.epic),
        toggleBtn("steamfree", "Steam", fgCfg.steamFree),
        new ButtonBuilder()
          .setCustomId("cfgp_btn_freecheck_free")
          .setLabel("Kontrol Et")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId("cfgp_btn_freeshow")
          .setLabel("Şimdi Göster")
          .setStyle(ButtonStyle.Primary)
      ),
      new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("cfgp_selch_freegames")
          .setPlaceholder("Ücretsiz oyun kanalını seç")
          .setChannelTypes(ChannelType.GuildText)
      ),
      new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId("cfgp_selrole_freegames")
          .setPlaceholder("Bildirim rolünü seç")
      ),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("cfgp_btn_freerolereset")
          .setLabel("Rolü Temizle")
          .setStyle(ButtonStyle.Secondary)
      ),
    ];

    return { embeds: [embed], components: rows };
  }

  if (panel === "indirim") {
    const fgCfg = freeGames.getConfig(guildId);

    const embed = new EmbedBuilder()
      .setColor("#3B82F6")
      .setTitle(`${guild.name} - Steam İndirim Takibi`)
      .setDescription("Steam indirim bildirimlerini ücretsiz oyunlardan ayrı olarak bu panelden yönetebilirsin.")
      .addFields(
        { name: "Durum", value: fmtState(fgCfg.dealsEnabled), inline: true },
        { name: "Bildirim Kanalı", value: fmtChannel(guild, fgCfg.dealsChannelId), inline: true },
        { name: "Bildirim Rolü", value: fmtRole(guild, fgCfg.dealsRoleId), inline: true },
        { name: "En Düşük İndirim", value: `%${fgCfg.minDiscount}`, inline: true }
      );

    const rows = [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("cfgp_nav_ucretsiz")
          .setLabel("Ücretsiz Oyunlar")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId("cfgp_nav_indirim")
          .setLabel("İndirimler")
          .setStyle(ButtonStyle.Primary)
      ),
      new ActionRowBuilder().addComponents(
        toggleBtn("steamdeals", "Takip", fgCfg.dealsEnabled),
        new ButtonBuilder()
          .setCustomId("cfgp_btn_mindisc")
          .setLabel(`Min: %${fgCfg.minDiscount}`)
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId("cfgp_btn_freecheck_deals")
          .setLabel("Kontrol Et")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId("cfgp_btn_dealsshow")
          .setLabel("Şimdi Göster")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId("cfgp_btn_dealsrolereset")
          .setLabel("Rolü Temizle")
          .setStyle(ButtonStyle.Secondary)
      ),
      new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("cfgp_selch_deals")
          .setPlaceholder("İndirim bildirim kanalını seç")
          .setChannelTypes(ChannelType.GuildText)
      ),
      new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId("cfgp_selrole_deals")
          .setPlaceholder("Bildirim rolünü seç")
      ),
    ];

    return { embeds: [embed], components: rows };
  }

  // panel === "otorol"
  const otorolId = db.get(`otorol_${guildId}`);
  const embed = new EmbedBuilder()
    .setColor("#2B2D31")
    .setTitle(`${guild.name} - Otorol Ayarları`)
    .setDescription("Sunucuya katılan yeni üyelere otomatik verilecek rolü aşağıdan seçebilirsin.")
    .addFields({ name: "Otorol", value: fmtRole(guild, otorolId), inline: true });

  const rows = [
    new ActionRowBuilder().addComponents(
      new RoleSelectMenuBuilder()
        .setCustomId("cfgp_selrole_otorol")
        .setPlaceholder("Otorol seç")
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("cfgp_btn_otorolreset")
        .setLabel("Otorolü Kapat")
        .setStyle(ButtonStyle.Danger)
        .setDisabled(!otorolId)
    ),
  ];

  return { embeds: [embed], components: rows };
}

function hasManagePerm(member, guild, id) {
  if (!member) return false;
  if (member.id === guild?.ownerId) return true;
  if (member.permissions.has(PermissionsBitField.Flags.Administrator)) return true;
  if (id === "cfgp_selrole_otorol" || id === "cfgp_btn_otorolreset") {
    return member.permissions.has(PermissionsBitField.Flags.ManageRoles);
  }
  return member.permissions.has(PermissionsBitField.Flags.ManageGuild);
}

async function createLogCategoryAndChannel(guild, client, name, topic, extraOverwrites = []) {
  const baseOverwrites = [
    { id: guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
    {
      id: client.user.id,
      allow: [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.EmbedLinks,
      ],
    },
    ...extraOverwrites,
  ];

  const logCategoryName = "Log Kanalları";
  let logCategory = guild.channels.cache.find(
    (c) => c.name === logCategoryName && c.type === ChannelType.GuildCategory
  );
  if (!logCategory) {
    logCategory = await guild.channels.create({
      name: logCategoryName,
      type: ChannelType.GuildCategory,
      permissionOverwrites: baseOverwrites,
    });
  }

  let channel =
    guild.channels.cache.find(
      (c) => c.name === name && c.type === ChannelType.GuildText && c.parentId === logCategory.id
    ) || guild.channels.cache.find((c) => c.name === name && c.type === ChannelType.GuildText);

  if (!channel) {
    channel = await guild.channels.create({
      name,
      type: ChannelType.GuildText,
      topic,
      parent: logCategory.id,
      permissionOverwrites: baseOverwrites,
    });
  }

  return channel;
}

function registerSettingsPanelHandler(client) {
  client.on("interactionCreate", async (interaction) => {
    if (!interaction.guild || !interaction.member) return;
    const id = interaction.customId;
    if (!id || !id.startsWith("cfgp_")) return;

    const isRelevant =
      interaction.isButton() ||
      interaction.isChannelSelectMenu() ||
      interaction.isRoleSelectMenu() ||
      interaction.isModalSubmit();
    if (!isRelevant) return;

    const guild = interaction.guild;
    const guildId = guild.id;

    if (!hasManagePerm(interaction.member, guild, id)) {
      return interaction.reply({
        content: "Bu paneli kullanmak için yetkin yetersiz.",
        ephemeral: true,
      }).catch(() => {});
    }

    const isAdmin =
      interaction.user.id === guild.ownerId ||
      interaction.member.permissions.has(PermissionsBitField.Flags.Administrator);

    try {
      // Switch between Ücretsiz Oyunlar and İndirimler inside /ucretsiz-oyun
      if (interaction.isButton() && id === "cfgp_nav_ucretsiz") {
        return interaction.update(renderPanel(guild, "ucretsiz"));
      }
      if (interaction.isButton() && id === "cfgp_nav_indirim") {
        return interaction.update(renderPanel(guild, "indirim"));
      }

      // Modal open for welcome card background URL
      if (interaction.isButton() && id === "cfgp_modal_bg") {
        const modal = new ModalBuilder()
          .setCustomId("cfgp_modal_bg_submit")
          .setTitle("Karşılama Arka Plan Linki");
        const input = new TextInputBuilder()
          .setCustomId("bg_url")
          .setLabel("https:// ile başlayan görsel linki")
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(500);
        modal.addComponents(new ActionRowBuilder().addComponents(input));
        return interaction.showModal(modal);
      }

      if (interaction.isModalSubmit() && id === "cfgp_modal_bg_submit") {
        const url = interaction.fields.getTextInputValue("bg_url").trim();
        if (!welcomeCard.isValidHttpsUrl(url)) {
          return interaction.reply({
            content: "Geçersiz link. https:// ile başlayan bir görsel URL'si gir.",
            ephemeral: true,
          });
        }
        db.set(`gelenGidenBg_${guildId}`, url);
        if (interaction.message) {
          await interaction.message.edit(renderPanel(guild, "log")).catch(() => {});
        }
        return interaction.reply({
          content: "Özel arka plan kaydedildi.",
          ephemeral: true,
        });
      }

      // Toggles
      if (interaction.isButton() && id.startsWith("cfgp_tog_")) {
        const name = id.slice("cfgp_tog_".length);

        if (name === "antiraid") {
          if (!isAdmin) {
            return interaction.reply({ content: "Anti-Raid ayarı için Yönetici yetkisi gerekiyor.", ephemeral: true });
          }
          const cur = security.getAntiRaidConfig(guildId);
          security.saveAntiRaidConfig(guildId, { ...cur, enabled: !cur.enabled });
          return interaction.update(renderPanel(guild, "koruma"));
        }

        if (name === "freegames") {
          const cur = freeGames.getConfig(guildId);
          if (!cur.enabled && !cur.channelId) {
            return interaction.reply({
              content: "Önce aşağıdaki menüden ücretsiz oyun bildirim kanalını seç.",
              ephemeral: true,
            });
          }
          freeGames.saveConfig(guildId, { ...cur, enabled: !cur.enabled });
          return interaction.update(renderPanel(guild, "ucretsiz"));
        }

        if (name === "epic") {
          const cur = freeGames.getConfig(guildId);
          freeGames.saveConfig(guildId, { ...cur, epic: !cur.epic });
          return interaction.update(renderPanel(guild, "ucretsiz"));
        }

        if (name === "steamfree") {
          const cur = freeGames.getConfig(guildId);
          freeGames.saveConfig(guildId, { ...cur, steamFree: !cur.steamFree });
          return interaction.update(renderPanel(guild, "ucretsiz"));
        }

        if (name === "steamdeals") {
          const cur = freeGames.getConfig(guildId);
          if (!cur.dealsEnabled && !cur.dealsChannelId) {
            return interaction.reply({
              content: "Önce aşağıdaki menüden indirim bildirim kanalını seç.",
              ephemeral: true,
            });
          }
          freeGames.saveConfig(guildId, { ...cur, dealsEnabled: !cur.dealsEnabled });
          return interaction.update(renderPanel(guild, "indirim"));
        }

        const def = TOGGLE_DEFS[name];
        if (!def) return;
        if (def.adminOnly && !isAdmin) {
          return interaction.reply({ content: "Bu ayar için Yönetici yetkisi gerekiyor.", ephemeral: true });
        }
        flipToggle(guildId, name);
        return interaction.update(renderPanel(guild, def.panel));
      }

      // Koruma buttons
      if (interaction.isButton() && id === "cfgp_btn_guardlog") {
        if (!isAdmin) {
          return interaction.reply({ content: "Bu ayar için Yönetici yetkisi gerekiyor.", ephemeral: true });
        }
        const hasLog = Boolean(db.get(`logchannelantibadword_${guildId}`) || db.get(`logchannelantireklam_${guildId}`));
        if (hasLog) {
          db.delete(`logchannelantibadword_${guildId}`);
          db.delete(`logchannelantireklam_${guildId}`);
          return interaction.update(renderPanel(guild, "koruma"));
        }
        await interaction.deferUpdate();
        const bw = await createLogCategoryAndChannel(guild, client, "anti-badword", "Log kanalı: ANTI BADWORD");
        const rk = await createLogCategoryAndChannel(guild, client, "anti-reklam", "Log kanalı: ANTI REKLAM");
        db.set(`logchannelantibadword_${guildId}`, bw.id);
        db.set(`logchannelantireklam_${guildId}`, rk.id);
        return interaction.editReply(renderPanel(guild, "koruma"));
      }

      if (interaction.isButton() && id.startsWith("cfgp_btn_raidaction_")) {
        if (!isAdmin) {
          return interaction.reply({ content: "Anti-Raid ayarı için Yönetici yetkisi gerekiyor.", ephemeral: true });
        }
        const action = id.slice("cfgp_btn_raidaction_".length);
        if (!["kick", "ban", "jail"].includes(action)) return;
        const cur = security.getAntiRaidConfig(guildId);
        security.saveAntiRaidConfig(guildId, { ...cur, action });
        return interaction.update(renderPanel(guild, "koruma"));
      }

      if (interaction.isButton() && id === "cfgp_btn_raidthresh") {
        if (!isAdmin) {
          return interaction.reply({ content: "Anti-Raid ayarı için Yönetici yetkisi gerekiyor.", ephemeral: true });
        }
        const presets = [
          { threshold: 5, windowSec: 10 },
          { threshold: 8, windowSec: 10 },
          { threshold: 10, windowSec: 15 },
          { threshold: 15, windowSec: 15 },
        ];
        const cur = security.getAntiRaidConfig(guildId);
        const idx = presets.findIndex((p) => p.threshold === cur.threshold && p.windowSec === cur.windowSec);
        const next = presets[(idx + 1) % presets.length];
        security.saveAntiRaidConfig(guildId, { ...cur, ...next });
        return interaction.update(renderPanel(guild, "koruma"));
      }

      if (interaction.isButton() && id === "cfgp_btn_raidage") {
        if (!isAdmin) {
          return interaction.reply({ content: "Anti-Raid ayarı için Yönetici yetkisi gerekiyor.", ephemeral: true });
        }
        const ages = [0, 3, 7, 14, 30];
        const cur = security.getAntiRaidConfig(guildId);
        const idx = ages.indexOf(cur.minAccountDays);
        const minAccountDays = ages[(idx + 1) % ages.length];
        security.saveAntiRaidConfig(guildId, { ...cur, minAccountDays });
        return interaction.update(renderPanel(guild, "koruma"));
      }

      // Log buttons
      if (interaction.isButton() && id === "cfgp_btn_bgreset") {
        db.delete(`gelenGidenBg_${guildId}`);
        return interaction.update(renderPanel(guild, "log"));
      }

      if (interaction.isButton() && id === "cfgp_btn_jltest") {
        await interaction.deferReply({ ephemeral: true });
        const bgUrl = db.get(`gelenGidenBg_${guildId}`) || null;
        const buf = await welcomeCard.renderWelcomeCard({
          member: interaction.member,
          guild,
          type: "join",
          bgUrl,
        });
        const att = new AttachmentBuilder(buf, { name: "test-hosgeldin.png" });
        return interaction.editReply({ files: [att] });
      }

      // Destek buttons
      if (interaction.isButton() && id === "cfgp_btn_ticketstats") {
        const prefix = `handledTickets_${guildId}_`;
        const entries = db
          .all()
          .filter((e) => e.id.startsWith(prefix))
          .map((e) => ({ userId: e.id.slice(prefix.length), count: Number(e.data) || 0 }))
          .filter((e) => e.count > 0)
          .sort((a, b) => b.count - a.count)
          .slice(0, 15);
        if (!entries.length) {
          return interaction.reply({ content: "Henüz ticket istatistiği yok.", ephemeral: true });
        }
        const embed = new EmbedBuilder()
          .setColor("#2B2D31")
          .setTitle("Destek İstatistikleri")
          .setDescription(entries.map((e, i) => `${i + 1}. <@${e.userId}> - ${e.count} ticket`).join("\n"));
        return interaction.reply({ embeds: [embed], ephemeral: true });
      }

      if (interaction.isButton() && id === "cfgp_btn_ticketstatreset") {
        if (!isAdmin) {
          return interaction.reply({ content: "Bu işlem için Yönetici yetkisi gerekiyor.", ephemeral: true });
        }
        const prefix = `handledTickets_${guildId}_`;
        const entries = db.all().filter((e) => e.id.startsWith(prefix));
        entries.forEach((e) => db.delete(e.id));
        return interaction.reply({ content: `${entries.length} istatistik kaydı sıfırlandı.`, ephemeral: true });
      }

      if (interaction.isButton() && id === "cfgp_btn_ticketlog") {
        if (!isAdmin) {
          return interaction.reply({ content: "Bu işlem için Yönetici yetkisi gerekiyor.", ephemeral: true });
        }
        const curLog = db.get(`logchanneldestekgecmisi_${guildId}`);
        if (curLog) {
          db.delete(`logchanneldestekgecmisi_${guildId}`);
          return interaction.update(renderPanel(guild, "destek"));
        }
        const staffRoleId = db.get(`desteksistem_${guildId}`)?.rol;
        const staffRole = staffRoleId ? guild.roles.cache.get(staffRoleId) : null;
        if (!staffRole) {
          return interaction.reply({ content: "Önce aşağıdaki menüden yetkili rolünü seç.", ephemeral: true });
        }
        await interaction.deferUpdate();
        const ch = await createLogCategoryAndChannel(
          guild,
          client,
          "destek-gecmisi",
          "Log kanalı: DESTEK GECMISI",
          [{ id: staffRole.id, allow: [PermissionsBitField.Flags.ViewChannel] }]
        );
        db.set(`logchanneldestekgecmisi_${guildId}`, ch.id);
        return interaction.editReply(renderPanel(guild, "destek"));
      }

      if (interaction.isButton() && id === "cfgp_btn_ticketreset") {
        if (!isAdmin) {
          return interaction.reply({ content: "Bu işlem için Yönetici yetkisi gerekiyor.", ephemeral: true });
        }
        db.delete(`desteksistem_${guildId}`);
        return interaction.update(renderPanel(guild, "destek"));
      }

      if (interaction.isButton() && id === "cfgp_btn_ticketpanel") {
        if (!isAdmin) {
          return interaction.reply({ content: "Bu işlem için Yönetici yetkisi gerekiyor.", ephemeral: true });
        }
        const sistem = db.get(`desteksistem_${guildId}`);
        if (!sistem?.rol || !sistem?.kanal || !sistem?.kategori) {
          return interaction.reply({
            content: "Önce aşağıdaki menülerden yetkili rolünü, panel kanalını ve ticket kategorisini seç.",
            ephemeral: true,
          });
        }
        const ch = guild.channels.cache.get(sistem.kanal);
        if (!ch?.send) {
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
          .setAuthor({ name: `${guild.name} - Destek`, iconURL: guild.iconURL({ dynamic: true }) || undefined })
          .setDescription("Yardım almak için aşağıdaki butona basarak özel destek kanalı açabilirsin.")
          .setTimestamp();
        await ch.send({ embeds: [embed], components: [row] });
        return interaction.reply({ content: `Destek paneli <#${ch.id}> kanalına gönderildi.`, ephemeral: true });
      }

      // Free games & Deals buttons
      if (interaction.isButton() && id === "cfgp_btn_mindisc") {
        const steps = [30, 50, 60, 70, 80, 90];
        const cur = freeGames.getConfig(guildId);
        const idx = steps.indexOf(cur.minDiscount);
        const nextVal = steps[(idx + 1) % steps.length];
        freeGames.saveConfig(guildId, { ...cur, minDiscount: nextVal });
        return interaction.update(renderPanel(guild, "indirim"));
      }

      if (interaction.isButton() && id === "cfgp_btn_freerolereset") {
        const cur = freeGames.getConfig(guildId);
        freeGames.saveConfig(guildId, { ...cur, roleId: null });
        return interaction.update(renderPanel(guild, "ucretsiz"));
      }

      if (interaction.isButton() && id === "cfgp_btn_dealsrolereset") {
        const cur = freeGames.getConfig(guildId);
        freeGames.saveConfig(guildId, { ...cur, dealsRoleId: null });
        return interaction.update(renderPanel(guild, "indirim"));
      }

      if (interaction.isButton() && id === "cfgp_btn_freecheck_free") {
        const cur = freeGames.getConfig(guildId);
        if (!cur.enabled || !cur.channelId) {
          return interaction.reply({ content: "Önce ücretsiz oyun kanalını seçip takibi aç.", ephemeral: true });
        }
        await interaction.deferReply({ ephemeral: true });
        const sources = await freeGames.fetchAllSources();
        const { freeSent } = await freeGames.broadcastSplitToGuild(client, guildId, sources);
        return interaction.editReply({
          content: freeSent > 0
            ? `<#${cur.channelId}> kanalına ${freeSent} yeni ücretsiz oyun gönderildi.`
            : "Şu an gönderilmemiş yeni ücretsiz oyun yok.",
        });
      }

      if (interaction.isButton() && id === "cfgp_btn_freecheck_deals") {
        const cur = freeGames.getConfig(guildId);
        if (!cur.dealsEnabled || !cur.dealsChannelId) {
          return interaction.reply({ content: "Önce indirim kanalını seçip takibi aç.", ephemeral: true });
        }
        await interaction.deferReply({ ephemeral: true });
        const sources = await freeGames.fetchAllSources();
        const { dealsSent } = await freeGames.broadcastSplitToGuild(client, guildId, sources);
        return interaction.editReply({
          content: dealsSent > 0
            ? `<#${cur.dealsChannelId}> kanalına ${dealsSent} yeni indirim gönderildi.`
            : "Şu an gönderilmemiş yeni indirim yok.",
        });
      }

      if (interaction.isButton() && id === "cfgp_btn_freeshow") {
        await interaction.deferReply({ ephemeral: true });
        const [epicData, steamFree] = await Promise.all([
          freeGames.fetchEpicFreeGames(),
          freeGames.fetchSteamFreeGiveaways(),
        ]);
        const items = [...epicData.current, ...epicData.upcoming, ...steamFree].slice(0, 5);
        if (!items.length) {
          return interaction.editReply({ content: "Şu an aktif ücretsiz oyun bulunamadı." });
        }
        return interaction.editReply({ embeds: items.map((item) => freeGames.buildDealEmbed(item)) });
      }

      if (interaction.isButton() && id === "cfgp_btn_dealsshow") {
        await interaction.deferReply({ ephemeral: true });
        const cur = freeGames.getConfig(guildId);
        const deals = await freeGames.fetchSteamSpecials(cur.minDiscount);
        if (!deals.length) {
          return interaction.editReply({ content: `%${cur.minDiscount} ve üzeri öne çıkan Steam indirimi bulunamadı.` });
        }
        return interaction.editReply({ embeds: deals.slice(0, 5).map((item) => freeGames.buildDealEmbed(item)) });
      }

      // Otorol reset
      if (interaction.isButton() && id === "cfgp_btn_otorolreset") {
        db.delete(`otorol_${guildId}`);
        return interaction.update(renderPanel(guild, "otorol"));
      }

      // Channel selectors
      if (interaction.isChannelSelectMenu()) {
        const chId = interaction.values[0];
        if (id === "cfgp_selch_raidlog") {
          if (!isAdmin) {
            return interaction.reply({ content: "Anti-Raid ayarı için Yönetici yetkisi gerekiyor.", ephemeral: true });
          }
          const cur = security.getAntiRaidConfig(guildId);
          security.saveAntiRaidConfig(guildId, { ...cur, logChannelId: chId });
          return interaction.update(renderPanel(guild, "koruma"));
        }
        if (id === "cfgp_selch_log") {
          db.set(`logchannels_${guildId}`, chId);
          db.set(`logdurum_${guildId}`, "açık");
          return interaction.update(renderPanel(guild, "log"));
        }
        if (id === "cfgp_selch_jl") {
          db.set(`gelenGidenKanal_${guildId}`, chId);
          if (db.get(`gelenGidenGorsel_${guildId}`) === undefined) {
            db.set(`gelenGidenGorsel_${guildId}`, true);
          }
          return interaction.update(renderPanel(guild, "log"));
        }
        if (id === "cfgp_selch_inv") {
          inviteTracker.saveInviteConfig(guildId, { channelId: chId });
          return interaction.update(renderPanel(guild, "log"));
        }
        if (id === "cfgp_selch_ticket") {
          const prev = db.get(`desteksistem_${guildId}`) || {};
          db.set(`desteksistem_${guildId}`, { ...prev, kanal: chId });
          return interaction.update(renderPanel(guild, "destek"));
        }
        if (id === "cfgp_selch_ticketcat") {
          const prev = db.get(`desteksistem_${guildId}`) || {};
          db.set(`desteksistem_${guildId}`, { ...prev, kategori: chId });
          return interaction.update(renderPanel(guild, "destek"));
        }
        if (id === "cfgp_selch_freegames") {
          const prev = freeGames.getConfig(guildId);
          freeGames.saveConfig(guildId, { ...prev, enabled: true, channelId: chId });
          return interaction.update(renderPanel(guild, "ucretsiz"));
        }
        if (id === "cfgp_selch_deals") {
          const prev = freeGames.getConfig(guildId);
          freeGames.saveConfig(guildId, { ...prev, dealsEnabled: true, dealsChannelId: chId });
          return interaction.update(renderPanel(guild, "indirim"));
        }
      }

      // Role selectors
      if (interaction.isRoleSelectMenu()) {
        const roleId = interaction.values[0];
        if (id === "cfgp_selrole_ticket") {
          const prev = db.get(`desteksistem_${guildId}`) || {};
          db.set(`desteksistem_${guildId}`, { ...prev, rol: roleId });
          return interaction.update(renderPanel(guild, "destek"));
        }
        if (id === "cfgp_selrole_freegames") {
          const prev = freeGames.getConfig(guildId);
          freeGames.saveConfig(guildId, { ...prev, roleId });
          return interaction.update(renderPanel(guild, "ucretsiz"));
        }
        if (id === "cfgp_selrole_deals") {
          const prev = freeGames.getConfig(guildId);
          freeGames.saveConfig(guildId, { ...prev, dealsRoleId: roleId });
          return interaction.update(renderPanel(guild, "indirim"));
        }
        if (id === "cfgp_selrole_otorol") {
          const role = guild.roles.cache.get(roleId);
          if (!role || role.id === guildId || role.managed) {
            return interaction.reply({ content: "Bu rol otorol olarak ayarlanamaz.", ephemeral: true });
          }
          const botMember = await guild.members.fetchMe();
          if (role.position >= botMember.roles.highest.position) {
            return interaction.reply({
              content: `Bot rolü **@${role.name}** rolünün altında. Önce bot rolünü yukarı taşı.`,
              ephemeral: true,
            });
          }
          db.set(`otorol_${guildId}`, roleId);
          return interaction.update(renderPanel(guild, "otorol"));
        }
      }
    } catch (err) {
      console.error("[SETTINGS PANEL]", err);
      if (!interaction.replied && !interaction.deferred) {
        return interaction.reply({
          content: "Ayar güncellenirken hata oluştu.",
          ephemeral: true,
        }).catch(() => {});
      }
    }
  });
}

module.exports = {
  PANELS,
  renderPanel,
  registerSettingsPanelHandler,
};
