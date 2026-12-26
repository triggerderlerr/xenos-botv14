const {
  ActionRowBuilder,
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
const punishSystem = require("./punishSystem");
const inviteTracker = require("./inviteTracker");
const freeGames = require("./freeGames");
const wordGame = require("./wordGame");
const welcomeCard = require("./welcomeCard");

const TABS = [
  { id: "koruma", label: "Koruma" },
  { id: "log", label: "Log ve Karşılama" },
  { id: "destek", label: "Destek ve Ceza" },
  { id: "oyunlar", label: "Ücretsiz ve İndirim" },
  { id: "diger", label: "Diğer" },
];

const TOGGLE_DEFS = {
  kufur: { key: "kufurengel_", on: "açık", off: null, tab: "koruma", adminOnly: false },
  reklam: { key: "reklamengel_", on: "açık", off: null, tab: "koruma", adminOnly: false },
  spam: { key: "antispam_", on: "açık", off: null, tab: "koruma", adminOnly: false },
  kanal: { key: "channelGuard_", on: true, off: null, tab: "koruma", adminOnly: true },
  rol: { key: "roleGuard_", on: true, off: null, tab: "koruma", adminOnly: true },
  sunucu: { key: "serverGuard_", on: true, off: null, tab: "koruma", adminOnly: true },
  logdurum: { key: "logdurum_", on: "açık", off: "kapalı", tab: "log", adminOnly: false },
  gorsel: { key: "gelenGidenGorsel_", on: true, off: false, defaultOn: true, tab: "log", adminOnly: false },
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

function tabRow(activeTab) {
  return new ActionRowBuilder().addComponents(
    TABS.map((t) =>
      new ButtonBuilder()
        .setCustomId(`cfgp_tab_${t.id}`)
        .setLabel(t.label)
        .setStyle(t.id === activeTab ? ButtonStyle.Primary : ButtonStyle.Secondary)
    )
  );
}

function toggleBtn(id, label, on) {
  return new ButtonBuilder()
    .setCustomId(`cfgp_tog_${id}`)
    .setLabel(`${label}: ${on ? "Açık" : "Kapalı"}`)
    .setStyle(on ? ButtonStyle.Success : ButtonStyle.Secondary);
}

function renderPanel(guild, tab = "koruma") {
  const guildId = guild.id;
  let subView = "free";
  let baseTab = tab;
  if (tab === "oyunlar_deals") {
    baseTab = "oyunlar";
    subView = "deals";
  } else if (tab === "oyunlar_free") {
    baseTab = "oyunlar";
    subView = "free";
  }
  const safeTab = TABS.some((t) => t.id === baseTab) ? baseTab : "koruma";
  const rows = [tabRow(safeTab)];

  if (safeTab === "koruma") {
    const kufur = isToggleOn(guildId, "kufur");
    const reklam = isToggleOn(guildId, "reklam");
    const spam = isToggleOn(guildId, "spam");
    const kanal = isToggleOn(guildId, "kanal");
    const rol = isToggleOn(guildId, "rol");
    const sunucu = isToggleOn(guildId, "sunucu");
    const antiRaid = security.getAntiRaidConfig(guildId);

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle(`${guild.name} - Koruma Ayarları`)
      .setDescription("Aşağıdaki butonlarla koruma sistemlerini tek tıkla açıp kapatabilirsin.")
      .addFields(
        { name: "Küfür Engel", value: fmtState(kufur), inline: true },
        { name: "Reklam Engel", value: fmtState(reklam), inline: true },
        { name: "Anti-Spam", value: fmtState(spam), inline: true },
        { name: "Kanal Koruma", value: fmtState(kanal), inline: true },
        { name: "Rol Koruma", value: fmtState(rol), inline: true },
        { name: "Sunucu Koruma", value: fmtState(sunucu), inline: true },
        {
          name: "Anti-Raid",
          value: antiRaid.enabled ? `Açık (${antiRaid.windowSec} sn / ${antiRaid.threshold} kişi)` : "Kapalı",
          inline: true,
        }
      );

    rows.push(
      new ActionRowBuilder().addComponents(
        toggleBtn("kufur", "Küfür", kufur),
        toggleBtn("reklam", "Reklam", reklam),
        toggleBtn("spam", "Spam", spam),
        toggleBtn("antiraid", "Anti-Raid", antiRaid.enabled)
      )
    );
    rows.push(
      new ActionRowBuilder().addComponents(
        toggleBtn("kanal", "Kanal", kanal),
        toggleBtn("rol", "Rol", rol),
        toggleBtn("sunucu", "Sunucu", sunucu)
      )
    );

    return { embeds: [embed], components: rows };
  }

  if (safeTab === "log") {
    const logOn = isToggleOn(guildId, "logdurum");
    const logCh = db.get(`logchannels_${guildId}`);
    const jlCh = db.get(`gelenGidenKanal_${guildId}`);
    const gorselOn = isToggleOn(guildId, "gorsel");
    const bgUrl = db.get(`gelenGidenBg_${guildId}`);
    const invCfg = inviteTracker.getInviteConfig(guildId);

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle(`${guild.name} - Log ve Karşılama`)
      .setDescription("Menülerden kanal seçebilir, butonlarla görsel kart ve log durumunu değiştirebilirsin.")
      .addFields(
        { name: "Log Sistemi", value: fmtState(logOn), inline: true },
        { name: "Genel Log", value: fmtChannel(guild, logCh), inline: true },
        { name: "Davet Log", value: fmtChannel(guild, invCfg.channelId), inline: true },
        { name: "Gelen-Giden", value: fmtChannel(guild, jlCh), inline: true },
        { name: "Görsel Kart", value: fmtState(gorselOn), inline: true },
        { name: "Arka Plan", value: bgUrl ? "Özel link" : "Varsayılan koyu", inline: true }
      );

    rows.push(
      new ActionRowBuilder().addComponents(
        toggleBtn("logdurum", "Log", logOn),
        toggleBtn("gorsel", "Görsel Kart", gorselOn),
        new ButtonBuilder()
          .setCustomId("cfgp_modal_bg")
          .setLabel("Arka Plan Linki")
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId("cfgp_btn_bgreset")
          .setLabel("Arka Planı Sıfırla")
          .setStyle(ButtonStyle.Secondary)
      )
    );
    rows.push(
      new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("cfgp_selch_log")
          .setPlaceholder("Genel log kanalını seç")
          .setChannelTypes(ChannelType.GuildText)
      )
    );
    rows.push(
      new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("cfgp_selch_jl")
          .setPlaceholder("Gelen-giden kanalını seç")
          .setChannelTypes(ChannelType.GuildText)
      )
    );
    rows.push(
      new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("cfgp_selch_inv")
          .setPlaceholder("Davet log kanalını seç")
          .setChannelTypes(ChannelType.GuildText)
      )
    );

    return { embeds: [embed], components: rows };
  }

  if (safeTab === "destek") {
    const ticket = db.get(`desteksistem_${guildId}`) || {};
    const jailCfg = punishSystem.getJailConfig(guildId);

    const embed = new EmbedBuilder()
      .setColor("#2B2D31")
      .setTitle(`${guild.name} - Destek ve Ceza`)
      .setDescription("Destek rol/kanalını ve karantina rolünü aşağıdan seçebilirsin. Kategori için `/destek ayarla` veya mevcut kategoriyi kullanır.")
      .addFields(
        { name: "Destek Yetkili Rolü", value: fmtRole(guild, ticket.rol), inline: true },
        { name: "Destek Kanalı", value: fmtChannel(guild, ticket.kanal), inline: true },
        { name: "Ticket Kategorisi", value: fmtChannel(guild, ticket.kategori), inline: true },
        { name: "Karantina Rolü", value: fmtRole(guild, jailCfg.roleId), inline: true },
        { name: "Karantina Log", value: fmtChannel(guild, jailCfg.logChannelId), inline: true }
      );

    rows.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("cfgp_btn_ticketpanel")
          .setLabel("Destek Panelini Gönder")
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId("cfgp_btn_ticketreset")
          .setLabel("Destek Sıfırla")
          .setStyle(ButtonStyle.Danger)
      )
    );
    rows.push(
      new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId("cfgp_selrole_ticket")
          .setPlaceholder("Destek yetkili rolünü seç")
      )
    );
    rows.push(
      new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("cfgp_selch_ticket")
          .setPlaceholder("Destek panel kanalını seç")
          .setChannelTypes(ChannelType.GuildText)
      )
    );
    rows.push(
      new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId("cfgp_selrole_jail")
          .setPlaceholder("Karantina rolünü seç")
      )
    );

    return { embeds: [embed], components: rows };
  }

  if (safeTab === "oyunlar") {
    const fgCfg = freeGames.getConfig(guildId);
    const isDeals = subView === "deals";

    const embed = new EmbedBuilder()
      .setColor(isDeals ? "#3B82F6" : "#10B981")
      .setTitle(
        isDeals
          ? `${guild.name} - Steam İndirim Ayarları`
          : `${guild.name} - Ücretsiz Oyun Ayarları`
      )
      .setDescription(
        isDeals
          ? "Steam indirim bildirimleri ücretsiz oyunlardan ayrı bir kanal ve rol kullanır."
          : "Epic Games ve Steam ücretsiz oyun bildirimleri indirimlerden ayrı bir kanal ve rol kullanır."
      );

    if (isDeals) {
      embed.addFields(
        { name: "İndirim Takibi", value: fmtState(fgCfg.dealsEnabled), inline: true },
        { name: "İndirim Kanalı", value: fmtChannel(guild, fgCfg.dealsChannelId), inline: true },
        { name: "Bildirim Rolü", value: fmtRole(guild, fgCfg.dealsRoleId), inline: true },
        { name: "En düşük indirim", value: `%${fgCfg.minDiscount}`, inline: true }
      );
      rows.push(
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("cfgp_tab_oyunlar_free")
            .setLabel("Ücretsiz Oyun")
            .setStyle(ButtonStyle.Secondary),
          new ButtonBuilder()
            .setCustomId("cfgp_tab_oyunlar_deals")
            .setLabel("İndirim")
            .setStyle(ButtonStyle.Primary),
          toggleBtn("steamdeals", "Takip", fgCfg.dealsEnabled),
          new ButtonBuilder()
            .setCustomId("cfgp_btn_mindisc")
            .setLabel(`Min: %${fgCfg.minDiscount}`)
            .setStyle(ButtonStyle.Secondary),
          new ButtonBuilder()
            .setCustomId("cfgp_btn_freecheck")
            .setLabel("Kontrol Et")
            .setStyle(ButtonStyle.Secondary)
        )
      );
      rows.push(
        new ActionRowBuilder().addComponents(
          new ChannelSelectMenuBuilder()
            .setCustomId("cfgp_selch_deals")
            .setPlaceholder("İndirim bildirim kanalını seç")
            .setChannelTypes(ChannelType.GuildText)
        )
      );
      rows.push(
        new ActionRowBuilder().addComponents(
          new RoleSelectMenuBuilder()
            .setCustomId("cfgp_selrole_deals")
            .setPlaceholder("İndirim bildirim rolünü seç")
        )
      );
      rows.push(
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("cfgp_btn_dealsrolereset")
            .setLabel("Rolü Temizle")
            .setStyle(ButtonStyle.Secondary)
        )
      );
    } else {
      embed.addFields(
        { name: "Ücretsiz Takibi", value: fmtState(fgCfg.enabled), inline: true },
        { name: "Oyun Kanalı", value: fmtChannel(guild, fgCfg.channelId), inline: true },
        { name: "Bildirim Rolü", value: fmtRole(guild, fgCfg.roleId), inline: true },
        { name: "Epic Games", value: fmtState(fgCfg.epic), inline: true },
        { name: "Steam Ücretsiz", value: fmtState(fgCfg.steamFree), inline: true }
      );
      rows.push(
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("cfgp_tab_oyunlar_free")
            .setLabel("Ücretsiz Oyun")
            .setStyle(ButtonStyle.Primary),
          new ButtonBuilder()
            .setCustomId("cfgp_tab_oyunlar_deals")
            .setLabel("İndirim")
            .setStyle(ButtonStyle.Secondary),
          toggleBtn("freegames", "Takip", fgCfg.enabled),
          toggleBtn("epic", "Epic", fgCfg.epic),
          toggleBtn("steamfree", "Steam", fgCfg.steamFree)
        )
      );
      rows.push(
        new ActionRowBuilder().addComponents(
          new ChannelSelectMenuBuilder()
            .setCustomId("cfgp_selch_freegames")
            .setPlaceholder("Ücretsiz oyun bildirim kanalını seç")
            .setChannelTypes(ChannelType.GuildText)
        )
      );
      rows.push(
        new ActionRowBuilder().addComponents(
          new RoleSelectMenuBuilder()
            .setCustomId("cfgp_selrole_freegames")
            .setPlaceholder("Ücretsiz oyun bildirim rolünü seç")
        )
      );
      rows.push(
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("cfgp_btn_freecheck")
            .setLabel("Şimdi Kontrol Et")
            .setStyle(ButtonStyle.Secondary),
          new ButtonBuilder()
            .setCustomId("cfgp_btn_freerolereset")
            .setLabel("Rolü Temizle")
            .setStyle(ButtonStyle.Secondary)
        )
      );
    }

    return { embeds: [embed], components: rows };
  }

  // tab === "diger"
  const otorolId = db.get(`otorol_${guildId}`);
  const wgCfg = wordGame.getConfig(guildId);
  const lvlCfg = db.get(`levelCfg_${guildId}`) || { mode: "off" };

  const embed = new EmbedBuilder()
    .setColor("#2B2D31")
    .setTitle(`${guild.name} - Diğer Ayarlar`)
    .setDescription("Otorol, seviye bildirimi ve kelime oyunu ayarlarını buradan yönetebilirsin.")
    .addFields(
      { name: "Otorol", value: fmtRole(guild, otorolId), inline: true },
      { name: "Seviye Bildirimi", value: lvlCfg.mode === "channel" ? fmtChannel(guild, lvlCfg.logChannelId) : lvlCfg.mode === "current" ? "Yazılan kanal" : "Kapalı", inline: true },
      { name: "Kelime Oyunu", value: wgCfg?.enabled ? `Açık (${fmtChannel(guild, wgCfg.channelId)})` : "Kapalı", inline: true }
    );

  rows.push(
    new ActionRowBuilder().addComponents(
      toggleBtn("wordgame", "Kelime Oyunu", Boolean(wgCfg?.enabled))
    )
  );
  rows.push(
    new ActionRowBuilder().addComponents(
      new RoleSelectMenuBuilder()
        .setCustomId("cfgp_selrole_otorol")
        .setPlaceholder("Otorol seç")
    )
  );
  rows.push(
    new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId("cfgp_selch_wordgame")
        .setPlaceholder("Kelime oyunu kanalını seç")
        .setChannelTypes(ChannelType.GuildText)
    )
  );

  return { embeds: [embed], components: rows };
}

function hasManagePerm(member, guild) {
  if (!member) return false;
  if (member.id === guild?.ownerId) return true;
  return (
    member.permissions.has(PermissionsBitField.Flags.Administrator) ||
    member.permissions.has(PermissionsBitField.Flags.ManageGuild)
  );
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

    if (!hasManagePerm(interaction.member, guild)) {
      return interaction.reply({
        content: "Bu paneli kullanmak için Sunucuyu Yönet yetkisi gerekiyor.",
        ephemeral: true,
      }).catch(() => {});
    }

    const isAdmin =
      interaction.user.id === guild.ownerId ||
      interaction.member.permissions.has(PermissionsBitField.Flags.Administrator);

    try {
      // Tab navigation
      if (interaction.isButton() && id.startsWith("cfgp_tab_")) {
        const tab = id.slice("cfgp_tab_".length);
        return interaction.update(renderPanel(guild, tab)).catch(() => {});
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

      // Modal submit for welcome card background URL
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
          return interaction.update(renderPanel(guild, "oyunlar_free"));
        }

        if (name === "epic") {
          const cur = freeGames.getConfig(guildId);
          freeGames.saveConfig(guildId, { ...cur, epic: !cur.epic });
          return interaction.update(renderPanel(guild, "oyunlar_free"));
        }

        if (name === "steamfree") {
          const cur = freeGames.getConfig(guildId);
          freeGames.saveConfig(guildId, { ...cur, steamFree: !cur.steamFree });
          return interaction.update(renderPanel(guild, "oyunlar_free"));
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
          return interaction.update(renderPanel(guild, "oyunlar_deals"));
        }

        if (name === "wordgame") {
          const cur = wordGame.getConfig(guildId);
          if (!cur?.enabled && !cur?.channelId) {
            return interaction.reply({
              content: "Önce aşağıdaki menüden kelime oyunu kanalını seç.",
              ephemeral: true,
            });
          }
          if (cur.enabled) {
            wordGame.saveConfig(guildId, { ...cur, enabled: false });
          } else {
            const starter = wordGame.pickStarterWord();
            const nextLetter = wordGame.getNextLetter(starter);
            wordGame.saveConfig(guildId, {
              ...cur,
              enabled: true,
              currentWord: starter,
              lastLetter: nextLetter,
              lastUserId: null,
              usedWords: [starter],
              chain: 0,
            });
          }
          return interaction.update(renderPanel(guild, "diger"));
        }

        const def = TOGGLE_DEFS[name];
        if (!def) return;
        if (def.adminOnly && !isAdmin) {
          return interaction.reply({ content: "Bu ayar için Yönetici yetkisi gerekiyor.", ephemeral: true });
        }
        flipToggle(guildId, name);
        return interaction.update(renderPanel(guild, def.tab));
      }

      // Action buttons
      if (interaction.isButton() && id === "cfgp_btn_bgreset") {
        db.delete(`gelenGidenBg_${guildId}`);
        return interaction.update(renderPanel(guild, "log"));
      }

      if (interaction.isButton() && id === "cfgp_btn_mindisc") {
        const steps = [30, 50, 60, 70, 80, 90];
        const cur = freeGames.getConfig(guildId);
        const idx = steps.indexOf(cur.minDiscount);
        const nextVal = steps[(idx + 1) % steps.length];
        freeGames.saveConfig(guildId, { ...cur, minDiscount: nextVal });
        return interaction.update(renderPanel(guild, "oyunlar_deals"));
      }

      if (interaction.isButton() && id === "cfgp_btn_freerolereset") {
        const cur = freeGames.getConfig(guildId);
        freeGames.saveConfig(guildId, { ...cur, roleId: null });
        return interaction.update(renderPanel(guild, "oyunlar_free"));
      }

      if (interaction.isButton() && id === "cfgp_btn_dealsrolereset") {
        const cur = freeGames.getConfig(guildId);
        freeGames.saveConfig(guildId, { ...cur, dealsRoleId: null });
        return interaction.update(renderPanel(guild, "oyunlar_deals"));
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
            content: "Önce destek rolünü ve kanalını seç. Kategori ayarlı değilse `/destek ayarla` ile bir kez kategori seçmen gerekiyor.",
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

      if (interaction.isButton() && id === "cfgp_btn_freecheck") {
        const cur = freeGames.getConfig(guildId);
        const freeActive = Boolean(cur.enabled && cur.channelId);
        const dealsActive = Boolean(cur.dealsEnabled && cur.dealsChannelId);
        if (!freeActive && !dealsActive) {
          return interaction.reply({
            content: "Önce ücretsiz oyun veya indirim kanalını seçip takibi aç.",
            ephemeral: true,
          });
        }
        await interaction.deferReply({ ephemeral: true });
        const sources = await freeGames.fetchAllSources();
        const { freeSent, dealsSent, total } = await freeGames.broadcastSplitToGuild(client, guildId, sources);
        if (total === 0) {
          return interaction.editReply({ content: "Şu an gönderilmemiş yeni fırsat yok." });
        }
        const parts = [];
        if (freeActive) parts.push(`Ücretsiz (<#${cur.channelId}>): ${freeSent}`);
        if (dealsActive) parts.push(`İndirim (<#${cur.dealsChannelId}>): ${dealsSent}`);
        return interaction.editReply({ content: `Gönderilen yeni bildirimler:\n${parts.join("\n")}` });
      }

      // Channel selectors
      if (interaction.isChannelSelectMenu()) {
        const chId = interaction.values[0];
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
        if (id === "cfgp_selch_freegames") {
          const prev = freeGames.getConfig(guildId);
          freeGames.saveConfig(guildId, { ...prev, enabled: true, channelId: chId });
          return interaction.update(renderPanel(guild, "oyunlar_free"));
        }
        if (id === "cfgp_selch_deals") {
          const prev = freeGames.getConfig(guildId);
          freeGames.saveConfig(guildId, { ...prev, dealsEnabled: true, dealsChannelId: chId });
          return interaction.update(renderPanel(guild, "oyunlar_deals"));
        }
        if (id === "cfgp_selch_wordgame") {
          const prev = wordGame.getConfig(guildId);
          const starter = wordGame.pickStarterWord();
          const nextLetter = wordGame.getNextLetter(starter);
          wordGame.saveConfig(guildId, {
            enabled: true,
            channelId: chId,
            currentWord: starter,
            lastLetter: nextLetter,
            lastUserId: null,
            usedWords: [starter],
            chain: 0,
            scores: prev?.scores || {},
          });
          const ch = guild.channels.cache.get(chId);
          if (ch?.send) {
            ch.send(
              `Kelime türetmece başladı. İlk kelime: **${starter}**.\n` +
              `Sıradaki harf: **${nextLetter.toLocaleUpperCase("tr-TR")}**.\n` +
              `Sohbet etmek için mesajının başına \`>\` veya \`!\` koyabilirsin.`
            ).catch(() => {});
          }
          return interaction.update(renderPanel(guild, "diger"));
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
        if (id === "cfgp_selrole_jail") {
          const role = guild.roles.cache.get(roleId);
          if (!role || role.id === guildId || role.managed || !role.editable) {
            return interaction.reply({
              content: "Bu rol karantina rolü olamaz (yetki sıramı kontrol et).",
              ephemeral: true,
            });
          }
          const prev = punishSystem.getJailConfig(guildId);
          punishSystem.saveJailConfig(guildId, { ...prev, roleId });
          return interaction.update(renderPanel(guild, "destek"));
        }
        if (id === "cfgp_selrole_freegames") {
          const prev = freeGames.getConfig(guildId);
          freeGames.saveConfig(guildId, { ...prev, roleId });
          return interaction.update(renderPanel(guild, "oyunlar_free"));
        }
        if (id === "cfgp_selrole_deals") {
          const prev = freeGames.getConfig(guildId);
          freeGames.saveConfig(guildId, { ...prev, dealsRoleId: roleId });
          return interaction.update(renderPanel(guild, "oyunlar_deals"));
        }
        if (id === "cfgp_selrole_otorol") {
          db.set(`otorol_${guildId}`, roleId);
          return interaction.update(renderPanel(guild, "diger"));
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
  TABS,
  renderPanel,
  registerSettingsPanelHandler,
};
