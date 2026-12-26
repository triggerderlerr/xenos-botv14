const {
  Client, Collection, GatewayIntentBits, Partials,
} = require("discord.js");
const path = require("path");
const db = require("./utils/database/kv");
const { readdirSync } = require("fs");
const fs = require("fs");
const connectMongo = require("./utils/database/mongo");
require("./utils/keep_alive.js");

require("dotenv").config({ path: path.resolve(__dirname, ".env") });

const INTENTS = [
  GatewayIntentBits.Guilds,
  GatewayIntentBits.GuildMembers,
  GatewayIntentBits.GuildModeration,
  GatewayIntentBits.GuildEmojisAndStickers,
  GatewayIntentBits.GuildVoiceStates,
  GatewayIntentBits.GuildMessages,
  GatewayIntentBits.GuildMessageReactions,
  GatewayIntentBits.MessageContent,
];
const PARTIALS = Object.values(Partials);

const client = new Client({
  intents: INTENTS,
  allowedMentions: {
    parse: ["users"],
  },
  partials: PARTIALS,
  retryLimit: 3,
  rest: {
    rejectOnRateLimit: (info) =>
      info.timeToReset > 8000 ||
      (info.method?.toLowerCase() === "patch" && info.route === "/channels/:id"),
  },
});

client.slashCommands = new Collection();

// Komutları Yükle (senkron; login öncesi tüm komutlar hazır olur)
function loadSlashCommands() {
  const startedAt = Date.now();
  let loaded = 0;

  const commandDirs = readdirSync("./commands/");
  for (const dir of commandDirs) {
    const dirPath = path.join("./commands", dir);
    if (!fs.statSync(dirPath).isDirectory()) continue;
    const commands = readdirSync(dirPath).filter(file => file.endsWith(".js"));
    for (const file of commands) {
      const filePath = path.resolve(dirPath, file);
      try {
        const command = require(filePath);
        if (!command.name || !command.description) {
          console.log(`[⚠️] Eksik isim veya açıklama: ${file}`);
          continue;
        }
        command.category = dir;
        client.slashCommands.set(command.name, command);
        loaded++;
      } catch (error) {
        console.error(`[❌] Komut hatası (${file}):`, error);
      }
    }
  }
  console.log(`[COMMANDS] ${loaded} komut yüklendi (${Date.now() - startedAt}ms)`);
}

loadSlashCommands();

// Event yükleme sistemi
const loadEvents = () => {
  const startedAt = Date.now();
  let coreCount = 0;
  let logCount = 0;

  const corePath = "./events/base-events";
  if (fs.existsSync(corePath)) {
    readdirSync(corePath)
      .filter(f => f.endsWith('.js'))
      .forEach(f => {
        const event = require(`${corePath}/${f}`);
        const name = f.split(".")[0];
        client.on(name, (...args) => event(client, ...args));
        coreCount++;
      });
  }

  const logsPath = "./events/log-events";
  if (fs.existsSync(logsPath)) {
    readdirSync(logsPath)
      .filter(f => f.endsWith('.js'))
      .forEach(f => {
        const event = require(`${logsPath}/${f}`);
        const name = f.split(".")[0];
        client.on(name, (...args) => event(client, ...args));
        logCount++;
      });
  }

  const protectionPath = "./events/protection-events";
  if (fs.existsSync(protectionPath)) {
    require('./events/protection-events/protectionEvents')(client);
  }

  // Kayıt paneli etkileşimleri (buton / rol-ekseni seçici / modal)
  require('./utils/registerPanelHandler')(client);

  // Müzik buton etkileşimleri
  require('./utils/music/musicButtonHandler')(client);

  // Çekiliş buton ve zamanlayıcı sistemi
  const giveaway = require('./utils/helpers/giveaway');
  giveaway.registerGiveawayHandler(client);
  client.once('ready', () => giveaway.startScheduler(client));

  // Ticket buton sistemi
  require('./utils/helpers/ticket').registerTicketHandler(client);

  // Özel ses odası (Join-to-Create) sistemi
  require('./utils/tempVoice').registerTempVoice(client);

  // Mini oyun (XOX & Düello) buton sistemi
  require('./utils/helpers/games').registerGameHandler(client);

  // Seviye / ses takip sistemi
  require('./utils/helpers/levelSystem').registerVoiceTracker(client);

  // Coin market seçici sistemi
  require('./utils/helpers/economy').registerCoinMarketHandler(client);

  // Rol alma paneli etkileşimleri
  require('./utils/helpers/rolePanel').registerRolePanelHandler(client);

  // Davet takip sistemi
  require('./utils/helpers/inviteTracker').registerInviteTracker(client);

  // Süreli karantina (jail) zamanlayıcısı
  const punishSystem = require('./utils/helpers/punishSystem');
  client.once('ready', () => punishSystem.startJailScheduler(client));

  // Ücretsiz oyun ve indirim takip zamanlayıcısı
  const freeGames = require('./utils/helpers/freeGames');
  client.once('ready', () => freeGames.startFreeGamesScheduler(client));

  // Butonlu kurulum paneli (/kurulum)
  require('./utils/helpers/settingsPanel').registerSettingsPanelHandler(client);

  // Emoji tepki rol (reaction role) sistemi
  require('./utils/helpers/reactionRoles').registerReactionRoleHandler(client);

  console.log(`[EVENTS] ${coreCount} core, ${logCount} log eventi ve alt sistemler yüklendi (${Date.now() - startedAt}ms)`);
};

loadEvents();

// Giriş (önce MongoDB bağlantısı ve KV cache yüklenir)
(async () => {
  await connectMongo();
  await db.init();
  client.login(process.env.TOKEN).catch(err => {
    console.error('[!] Geçersiz token. Giriş yapılamadı!');
  });
})();

// Hata Yakalama
process.on('unhandledRejection', error => {
  console.error(`[HATA] - ${error}`);
});

process.on('uncaughtException', error => {
  console.error(`[HATA] - ${error}`);
});

client.on('warn', m => {
  console.log(`[WARN - 1] - ${m}`);
});

client.on('error', m => {
  console.log(`[HATA - 1] - ${m}`);
});
