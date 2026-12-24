const {
  ChannelType, Client, Collection, GatewayIntentBits, Partials, PermissionsBitField,
  EmbedBuilder, ButtonBuilder, ActionRowBuilder, ButtonStyle
} = require("discord.js");
const path = require("path");
const db = require("./utils/database/kv");
const { readdirSync } = require("fs");
const fs = require("fs");

// Yeni utils yapısı
const CommandManager = require('./utils/managers/CommandManager');
const messages = require('./utils/constants/messages');
const connectMongo = require('./utils/database/mongo');
const keep_alive = require("./utils/keep_alive.js");

// Rate limit yönetimi için değişkenler
const rateLimits = new Map();
const RATE_LIMIT_WINDOW = 60000; // 1 dakika
const MAX_REQUESTS = 50; // 1 dakikada maksimum istek sayısı

require("dotenv").config({ path: path.resolve(__dirname, ".env") });

const INTENTS = [
  GatewayIntentBits.Guilds,
  GatewayIntentBits.GuildMembers,
  GatewayIntentBits.GuildModeration,
  GatewayIntentBits.GuildEmojisAndStickers,
  GatewayIntentBits.GuildVoiceStates,
  GatewayIntentBits.GuildMessages,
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
});

// Command Manager entegrasyonu
const commandManager = new CommandManager();
client.commandManager = commandManager;

global.client = client;
client.commands = (global.commands = []);
client.slashCommands = new Collection();
client.cooldown = new Collection();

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
        client.commandManager.registerCommand(command);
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

  console.log(`[EVENTS] ${coreCount} core, ${logCount} log eventi + koruma/panel/müzik/çekiliş/ticket yüklendi (${Date.now() - startedAt}ms)`);
};

loadEvents();

// Rate limit kontrol fonksiyonu
function checkRateLimit(guildId) {
  const now = Date.now();
  const userRequests = rateLimits.get(guildId) || [];
  
  // Eski istekleri temizle
  const recentRequests = userRequests.filter(time => now - time < RATE_LIMIT_WINDOW);
  
  if (recentRequests.length >= MAX_REQUESTS) {
    return false;
  }
  
  recentRequests.push(now);
  rateLimits.set(guildId, recentRequests);
  return true;
}

// Üye Ayrılma Olayı
client.on("guildMemberRemove", async member => {
  // Stats sistemi kapalıysa hiçbir kontrol/istek yapma
  if (db.get(`statsdurum_${member.guild.id}`) !== 'açık') return;

  const toplam = db.get(`statkanal1_${member.guild.id}`) || "";
  const uye = db.get(`statkanal2_${member.guild.id}`) || "";
  const bot = db.get(`statkanal3_${member.guild.id}`) || "";

  if (!toplam || !uye || !bot) return;

  // Rate limit kontrolü
  if (!checkRateLimit(member.guild.id)) {
    console.log(`[RATE LIMIT] ${member.guild.id} sunucusu için rate limit aşıldı`);
    return;
  }

  try {
    // Tüm kanal güncellemelerini tek seferde yap
    await Promise.all([
      member.guild.channels.cache.get(toplam)?.setName(`💜 Toplam ${member.guild.memberCount}`),
      member.guild.channels.cache.get(uye)?.setName(`💜 Üye ${member.guild.members.cache.filter(m => m.user && !m.user.bot).size}`),
      member.guild.channels.cache.get(bot)?.setName(`🤖 Bot - ${member.guild.members.cache.filter(m => m.user && m.user.bot).size}`)
    ]);
  } catch (error) {
    console.error(`[ERROR] Kanal güncellemeleri sırasında hata: ${error}`);
  }
});

// Yedek dosyasının yolu
const backupFile = path.join(__dirname, "utils/channels.json");

function loadBackup() {
    if (!fs.existsSync(backupFile)) return {};
    try {
      return JSON.parse(fs.readFileSync(backupFile, "utf-8"));
    } catch {
      return {};
    }
}

client.on("ready", async () => {
  const backups = loadBackup();
  const tasks = [];

  for (const guildID in backups) {
    const guild = client.guilds.cache.get(guildID);
    if (!guild) continue;
    for (const channelID in backups[guildID]) {
      tasks.push(
        (async () => {
          const channel = guild.channels.cache.get(channelID) || await client.channels.fetch(channelID).catch((error) => {
            if (error?.code !== 10003) {
              console.error(`Kanal ${channelID} kontrol edilirken hata oluştu:`, error);
            }
            return null;
          });
          if (channel && channel.type === ChannelType.GuildVoice && channel.members.size === 0) {
            await channel.delete().catch((err) => {
              if (err?.code !== 10003) console.error(`Kanal ${channelID} silinirken hata:`, err);
            });
          }
        })()
      );
    }
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
});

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
