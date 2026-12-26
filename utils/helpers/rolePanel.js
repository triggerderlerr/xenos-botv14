const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  PermissionsBitField,
  StringSelectMenuBuilder,
} = require("discord.js");
const db = require("../database/kv");

const DANGEROUS_PERMS = [
  PermissionsBitField.Flags.Administrator,
  PermissionsBitField.Flags.ManageGuild,
  PermissionsBitField.Flags.ManageRoles,
  PermissionsBitField.Flags.ManageChannels,
  PermissionsBitField.Flags.BanMembers,
  PermissionsBitField.Flags.KickMembers,
  PermissionsBitField.Flags.ModerateMembers,
];

function isSafeAssignableRole(guild, role) {
  if (!guild || !role) return { ok: false, reason: "Rol bulunamadı." };
  if (role.id === guild.id) return { ok: false, reason: "@everyone rolü kullanılamaz." };
  if (role.managed) return { ok: false, reason: "Bu rol bir bot veya entegrasyon tarafından yönetiliyor." };
  if (!role.editable) return { ok: false, reason: "Bu rol benim yetki sıramın üstünde, yönetemiyorum." };
  const hasDanger = DANGEROUS_PERMS.some((perm) => role.permissions.has(perm));
  if (hasDanger) {
    return { ok: false, reason: "Yönetici veya moderasyon yetkisi olan roller bu listede kullanılamaz." };
  }
  return { ok: true };
}

function getPanels(guildId) {
  const data = db.get(`rolePanels_${guildId}`);
  return data && typeof data === "object" && !Array.isArray(data) ? data : {};
}

function savePanels(guildId, panels) {
  db.set(`rolePanels_${guildId}`, panels);
}

function buildPanelPayload(guild, panel) {
  const validRoles = (panel.roles || []).filter((r) => guild.roles.cache.has(r.roleId));
  const lines = validRoles.length
    ? validRoles.map((r) => `<@&${r.roleId}>`).join("\n")
    : "Bu panelde henüz rol yok.";

  const embed = new EmbedBuilder()
    .setColor("#2B2D31")
    .setTitle(panel.title || "Rol Seçimi")
    .setDescription(panel.description ? `${panel.description}\n\n${lines}` : lines);

  if (panel.single) {
    embed.setFooter({ text: "Aynı anda tek rol seçebilirsin." });
  }

  const components = [];
  if (validRoles.length > 0) {
    if (panel.mode === "buttons") {
      let currentRow = new ActionRowBuilder();
      for (const item of validRoles.slice(0, 25)) {
        const role = guild.roles.cache.get(item.roleId);
        const label = String(item.label || role?.name || "Rol").slice(0, 80);
        if (currentRow.components.length >= 5) {
          components.push(currentRow);
          currentRow = new ActionRowBuilder();
        }
        const btn = new ButtonBuilder()
          .setCustomId(`rpanel_btn_${item.roleId}`)
          .setLabel(label)
          .setStyle(ButtonStyle.Secondary);
        if (item.emoji) btn.setEmoji(item.emoji);
        currentRow.addComponents(btn);
      }
      if (currentRow.components.length > 0) components.push(currentRow);
    } else {
      const slice = validRoles.slice(0, 25);
      const menu = new StringSelectMenuBuilder()
        .setCustomId("rpanel_menu")
        .setPlaceholder(panel.single ? "Bir rol seç" : "Almak istediğin rolleri seç")
        .setMinValues(0)
        .setMaxValues(panel.single ? 1 : slice.length)
        .addOptions(
          slice.map((item) => {
            const role = guild.roles.cache.get(item.roleId);
            const opt = {
              label: String(item.label || role?.name || "Rol").slice(0, 100),
              value: item.roleId,
            };
            if (item.emoji) opt.emoji = item.emoji;
            return opt;
          })
        );
      components.push(new ActionRowBuilder().addComponents(menu));
      components.push(
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("rpanel_clear")
            .setLabel("Rolleri Temizle")
            .setStyle(ButtonStyle.Secondary)
        )
      );
    }
  }

  return { embeds: [embed], components };
}

function registerRolePanelHandler(client) {
  client.on("interactionCreate", async (interaction) => {
    if (!interaction.guild || !interaction.member) return;

    const isBtn = interaction.isButton() && (interaction.customId.startsWith("rpanel_btn_") || interaction.customId === "rpanel_clear");
    const isMenu = interaction.isStringSelectMenu() && interaction.customId === "rpanel_menu";
    if (!isBtn && !isMenu) return;

    const guild = interaction.guild;
    const panels = getPanels(guild.id);
    const panel = panels[interaction.message.id];

    if (!panel) {
      return interaction.reply({
        content: "Bu rol panelinin kaydı bulunamadı.",
        ephemeral: true,
      }).catch(() => {});
    }

    const panelRoleIds = panel.roles
      .map((r) => r.roleId)
      .filter((id) => {
        const role = guild.roles.cache.get(id);
        return role && isSafeAssignableRole(guild, role).ok;
      });

    try {
      if (interaction.isButton() && interaction.customId === "rpanel_clear") {
        const toRemove = panelRoleIds.filter((id) => interaction.member.roles.cache.has(id));
        if (!toRemove.length) {
          return interaction.reply({ content: "Bu panelden aldığın bir rol yok.", ephemeral: true });
        }
        await interaction.member.roles.remove(toRemove);
        return interaction.reply({ content: "Bu paneldeki rollerin kaldırıldı.", ephemeral: true });
      }

      if (interaction.isButton() && interaction.customId.startsWith("rpanel_btn_")) {
        const roleId = interaction.customId.slice("rpanel_btn_".length);
        const role = guild.roles.cache.get(roleId);
        if (!panelRoleIds.includes(roleId) || !role) {
          return interaction.reply({ content: "Bu rol artık panelde kullanılamıyor.", ephemeral: true });
        }

        if (interaction.member.roles.cache.has(roleId)) {
          await interaction.member.roles.remove(roleId);
          return interaction.reply({ content: `<@&${roleId}> rolü alındı.`, ephemeral: true });
        }

        if (panel.single) {
          const others = panelRoleIds.filter((id) => id !== roleId && interaction.member.roles.cache.has(id));
          if (others.length) await interaction.member.roles.remove(others);
        }
        await interaction.member.roles.add(roleId);
        return interaction.reply({ content: `<@&${roleId}> rolü verildi.`, ephemeral: true });
      }

      if (isMenu) {
        const selected = interaction.values.filter((id) => panelRoleIds.includes(id));
        const finalSelected = panel.single ? selected.slice(0, 1) : selected;
        const selectedSet = new Set(finalSelected);

        const toAdd = finalSelected.filter((id) => !interaction.member.roles.cache.has(id));
        const toRemove = panelRoleIds.filter((id) => !selectedSet.has(id) && interaction.member.roles.cache.has(id));

        if (toAdd.length) await interaction.member.roles.add(toAdd);
        if (toRemove.length) await interaction.member.roles.remove(toRemove);

        const parts = [];
        if (toAdd.length) parts.push(`Verilen: ${toAdd.map((id) => `<@&${id}>`).join(", ")}`);
        if (toRemove.length) parts.push(`Alınan: ${toRemove.map((id) => `<@&${id}>`).join(", ")}`);
        return interaction.reply({
          content: parts.length ? parts.join("\n") : "Rollerinde değişiklik olmadı.",
          ephemeral: true,
        });
      }
    } catch (err) {
      console.error("[ROLE PANEL]", err.message);
      return interaction.reply({
        content: "Rol güncellenirken hata oluştu. Yetki sıramı kontrol et.",
        ephemeral: true,
      }).catch(() => {});
    }
  });
}

module.exports = {
  isSafeAssignableRole,
  getPanels,
  savePanels,
  buildPanelPayload,
  registerRolePanelHandler,
};
