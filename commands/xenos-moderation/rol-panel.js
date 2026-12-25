const { PermissionsBitField } = require("discord.js");
const rolePanel = require("../../utils/helpers/rolePanel");

module.exports = {
  name: "rol-panel",
  description: "Üyelerin buton veya menüyle kendi rolünü seçtiği panel kurar.",
  type: 1,
  options: [
    {
      name: "olustur",
      description: "Yeni bir rol alma paneli oluşturur.",
      type: 1,
      options: [
        { name: "baslik", description: "Panel başlığı", type: 3, required: true },
        {
          name: "gorunum",
          description: "Rollerin gösterim şekli",
          type: 3,
          required: true,
          choices: [
            { name: "Açılır Menü", value: "menu" },
            { name: "Butonlar", value: "buttons" },
          ],
        },
        { name: "rol1", description: "1. rol", type: 8, required: true },
        { name: "rol2", description: "2. rol", type: 8, required: false },
        { name: "rol3", description: "3. rol", type: 8, required: false },
        { name: "rol4", description: "4. rol", type: 8, required: false },
        { name: "rol5", description: "5. rol", type: 8, required: false },
        { name: "aciklama", description: "Panel açıklaması", type: 3, required: false },
        {
          name: "kanal",
          description: "Gönderilecek kanal (boşsa bu kanal)",
          type: 7,
          required: false,
          channel_types: [0],
        },
        {
          name: "tek-secim",
          description: "Aynı anda sadece tek rol seçilebilsin mi?",
          type: 5,
          required: false,
        },
      ],
    },
    {
      name: "ekle",
      description: "Mevcut bir rol paneline yeni rol ekler.",
      type: 1,
      options: [
        { name: "mesaj-id", description: "Panel mesajının ID'si", type: 3, required: true },
        { name: "rol", description: "Eklenecek rol", type: 8, required: true },
        { name: "etiket", description: "Buton veya menüde görünecek ad", type: 3, required: false },
      ],
    },
    {
      name: "cikar",
      description: "Mevcut bir rol panelinden rol kaldırır.",
      type: 1,
      options: [
        { name: "mesaj-id", description: "Panel mesajının ID'si", type: 3, required: true },
        { name: "rol", description: "Kaldırılacak rol", type: 8, required: true },
      ],
    },
  ],

  run: async (client, interaction) => {
    if (
      !interaction.member.permissions.has(PermissionsBitField.Flags.ManageRoles) &&
      !interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)
    ) {
      return interaction.reply({
        content: "Bu komut için Rolleri Yönet yetkisi gerekiyor.",
        ephemeral: true,
      });
    }

    const sub = interaction.options.getSubcommand();
    const guild = interaction.guild;

    if (sub === "olustur") {
      const title = interaction.options.getString("baslik").slice(0, 100);
      const mode = interaction.options.getString("gorunum");
      const description = interaction.options.getString("aciklama") || "";
      const targetChannel = interaction.options.getChannel("kanal") || interaction.channel;
      const single = interaction.options.getBoolean("tek-secim") || false;

      const rawRoles = ["rol1", "rol2", "rol3", "rol4", "rol5"]
        .map((name) => interaction.options.getRole(name))
        .filter(Boolean);

      const roles = [];
      const seen = new Set();
      for (const role of rawRoles) {
        if (seen.has(role.id)) continue;
        const check = rolePanel.isSafeAssignableRole(guild, role);
        if (!check.ok) {
          return interaction.reply({
            content: `${role.name}: ${check.reason}`,
            ephemeral: true,
          });
        }
        seen.add(role.id);
        roles.push({ roleId: role.id, label: role.name.slice(0, 80) });
      }

      const panelData = {
        title,
        description,
        mode,
        single,
        channelId: targetChannel.id,
        roles,
      };

      const payload = rolePanel.buildPanelPayload(guild, panelData);
      let sent;
      try {
        sent = await targetChannel.send(payload);
      } catch (err) {
        return interaction.reply({
          content: `Panel <#${targetChannel.id}> kanalına gönderilemedi: ${err.message}`,
          ephemeral: true,
        });
      }

      const panels = rolePanel.getPanels(guild.id);
      panels[sent.id] = panelData;
      rolePanel.savePanels(guild.id, panels);

      return interaction.reply({
        content: `Rol paneli <#${targetChannel.id}> kanalına gönderildi. Mesaj ID: \`${sent.id}\``,
        ephemeral: true,
      });
    }

    const messageId = interaction.options.getString("mesaj-id").trim();
    const role = interaction.options.getRole("rol");
    const panels = rolePanel.getPanels(guild.id);
    const panel = panels[messageId];
    if (!panel) {
      return interaction.reply({
        content: "Bu ID ile kayıtlı rol paneli bulunamadı.",
        ephemeral: true,
      });
    }

    const ch = guild.channels.cache.get(panel.channelId);
    const msg = ch ? await ch.messages.fetch(messageId).catch(() => null) : null;
    if (!msg) {
      return interaction.reply({
        content: "Panel mesajına ulaşılamadı (silinmiş olabilir).",
        ephemeral: true,
      });
    }

    if (sub === "ekle") {
      const check = rolePanel.isSafeAssignableRole(guild, role);
      if (!check.ok) {
        return interaction.reply({ content: check.reason, ephemeral: true });
      }
      if (panel.roles.some((r) => r.roleId === role.id)) {
        return interaction.reply({ content: `<@&${role.id}> zaten bu panelde var.`, ephemeral: true });
      }
      if (panel.roles.length >= 25) {
        return interaction.reply({ content: "Bir panelde en fazla 25 rol olabilir.", ephemeral: true });
      }
      const label = (interaction.options.getString("etiket") || role.name).slice(0, 80);
      panel.roles.push({ roleId: role.id, label });
      rolePanel.savePanels(guild.id, panels);
      await msg.edit(rolePanel.buildPanelPayload(guild, panel)).catch(() => {});
      return interaction.reply({
        content: `<@&${role.id}> panele eklendi.`,
        ephemeral: true,
      });
    }

    // sub === "cikar"
    const prevLen = panel.roles.length;
    panel.roles = panel.roles.filter((r) => r.roleId !== role.id);
    if (panel.roles.length === prevLen) {
      return interaction.reply({ content: `<@&${role.id}> bu panelde yok.`, ephemeral: true });
    }
    rolePanel.savePanels(guild.id, panels);
    await msg.edit(rolePanel.buildPanelPayload(guild, panel)).catch(() => {});
    return interaction.reply({
      content: `<@&${role.id}> panelden çıkarıldı.`,
      ephemeral: true,
    });
  },
};
