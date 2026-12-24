const { EmbedBuilder } = require("discord.js");
const messages = require("../../utils/constants/messages");

// Komut rate-limit verisi bellekte tutulur (her komutta diske JSON yazmayı önler)
const cooldowns = new Map();
const commandCounts = new Map();
const RATE_WINDOW_MS = 5000;
const RATE_MAX = 5;
const COOLDOWN_MS = 10000;

module.exports = async (client, interaction) => {
  if (!client.isReady()) {
    if (interaction.isAutocomplete()) return interaction.respond([]).catch(() => {});
    const embed = new EmbedBuilder()
      .setColor("#FF0000")
      .setTitle("Bot Henüz Hazır Değil")
      .setDescription("🚫 | Bot şu anda tam olarak yüklenmedi. Lütfen biraz bekleyip tekrar deneyin.")
      .setTimestamp()
      .setFooter({ text: "Bu mesaj otomatik olarak oluşturulmuştur.", iconURL: client.user.displayAvatarURL() });

    return interaction.reply({ embeds: [embed], ephemeral: true }).catch(() => {});
  }

  if (!client.guilds.cache.has(interaction.guildId)) {
    if (interaction.isAutocomplete()) return interaction.respond([]).catch(() => {});
    return interaction.reply({
      content: "🚫 | Bu bot yalnızca bulunduğu sunucularda kullanılabilir.",
      ephemeral: true,
    }).catch(() => {});
  }

  if (interaction.isAutocomplete()) {
    const command = client.slashCommands.get(interaction.commandName);
    if (command && typeof command.autocomplete === "function") {
      try {
        await command.autocomplete(client, interaction);
      } catch (err) {
        console.error(`[AUTOCOMPLETE] ${interaction.commandName}:`, err.message);
        await interaction.respond([]).catch(() => {});
      }
    }
    return;
  }

  if (!interaction.isCommand()) return;

  const userId = interaction.user.id;
  const now = Date.now();
  const cdUntil = cooldowns.get(userId);

  if (cdUntil) {
    const remaining = cdUntil - now;
    if (remaining > 0) {
      return interaction.reply({
        content: `🔒 | Çok hızlı bir şekilde komut gönderiyorsunuz! Lütfen ${Math.ceil(remaining / 1000)} saniye bekleyin.`,
        ephemeral: true,
      }).catch(() => {});
    }
    cooldowns.delete(userId);
  }

  const counter = commandCounts.get(userId);
  if (!counter || now - counter.lastCommand > RATE_WINDOW_MS) {
    commandCounts.set(userId, { count: 1, lastCommand: now });
  } else if (counter.count >= RATE_MAX) {
    cooldowns.set(userId, now + COOLDOWN_MS);
    commandCounts.delete(userId);
    return interaction.reply({
      content: "🔒 | Çok hızlı bir şekilde komut gönderiyorsunuz! Lütfen 10 saniye bekleyin.",
      ephemeral: true,
    }).catch(() => {});
  } else {
    counter.count++;
    counter.lastCommand = now;
  }

  try {
    const command = client.slashCommands.get(interaction.commandName);
    if (!command) {
      return interaction.reply({ content: `${interaction.commandName} geçerli bir komut değil.`, ephemeral: true });
    }

    console.log(`[CMD] ${interaction.guild?.name || "DM"} | ${interaction.user.username} => /${command.name}`);

    if (command.execute) {
      await command.execute(client, interaction, interaction.options);
    } else if (command.run) {
      await command.run(client, interaction, interaction.options);
    } else {
      throw new Error("Bu komut için geçerli bir çalıştırma fonksiyonu bulunamadı.");
    }
  } catch (err) {
    console.error(`[CMD ERROR] /${interaction.commandName}:`, err);
    const payload = { content: messages.ERRORS.COMMAND_ERROR, ephemeral: true };
    if (interaction.deferred || interaction.replied) {
      return interaction.followUp(payload).catch(() => {});
    }
    return interaction.reply(payload).catch(() => {});
  }
};
