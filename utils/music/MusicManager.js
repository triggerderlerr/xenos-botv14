const { 
  joinVoiceChannel, 
  createAudioPlayer, 
  createAudioResource, 
  AudioPlayerStatus, 
  VoiceConnectionStatus, 
  entersState,
  StreamType,
  generateDependencyReport
} = require('@discordjs/voice');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const ffmpegStatic = require('ffmpeg-static');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

const AUDIO_FILTERS = {
  kapali: null,
  bassboost: 'bass=g=10:f=110:w=0.6',
  nightcore: 'asetrate=48000*1.22,aresample=48000,atempo=1.05',
  vaporwave: 'asetrate=48000*0.82,aresample=48000,atempo=0.95',
  '8d': 'apulsator=hz=0.125',
  tiz: 'treble=g=8',
  dengeleyici: 'dynaudnorm=f=200',
};

const FILTER_LABELS = {
  kapali: 'Kapalı',
  bassboost: 'Bassboost',
  nightcore: 'Nightcore',
  vaporwave: 'Vaporwave',
  '8d': '8D',
  tiz: 'Tiz',
  dengeleyici: 'Ses Dengeleyici',
};

class MusicManager {
  constructor() {
    this.queues = new Map();
    this.AUDIO_FILTERS = AUDIO_FILTERS;
    this.FILTER_LABELS = FILTER_LABELS;
    this.binaryPath = this.resolveYtDlpBinary();
    this.initPromise = this.ensureYtDlpBinary();
    console.log('[MUSIC DEPS]\n' + generateDependencyReport());
  }

  // İşletim sistemine uygun binary yolunu belirler
  resolveYtDlpBinary() {
    const isWin = process.platform === 'win32';
    const localBinDir = path.join(__dirname, '../../bin');
    if (!fs.existsSync(localBinDir)) {
      try { fs.mkdirSync(localBinDir, { recursive: true }); } catch (_) {}
    }

    const localBin = path.join(localBinDir, isWin ? 'yt-dlp.exe' : 'yt-dlp');
    if (fs.existsSync(localBin)) {
      return localBin;
    }

    if (isWin && process.env.LOCALAPPDATA) {
      const wingetPath = path.join(process.env.LOCALAPPDATA, 'Microsoft\\WinGet\\Packages\\yt-dlp.yt-dlp_Microsoft.Winget.Source_8wekyb3d8bbwe\\yt-dlp.exe');
      if (fs.existsSync(wingetPath)) {
        return wingetPath;
      }
    }

    return localBin;
  }

  // Binary yoksa doğrudan GitHub CDN'den stream olarak indirir
  async ensureYtDlpBinary() {
    if (fs.existsSync(this.binaryPath)) {
      return this.binaryPath;
    }

    const isWin = process.platform === 'win32';
    const url = isWin
      ? 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe'
      : 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp';

    console.log(`[MUSIC] yt-dlp binary indiriliyor (${process.platform}): ${this.binaryPath}`);

    try {
      const response = await axios({
        method: 'GET',
        url: url,
        responseType: 'stream',
        maxRedirects: 10,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      });

      const writer = fs.createWriteStream(this.binaryPath);
      response.data.pipe(writer);

      await new Promise((resolve, reject) => {
        writer.on('finish', () => {
          try {
            if (!isWin) {
              fs.chmodSync(this.binaryPath, 0o755);
            }
            console.log('[MUSIC] yt-dlp başarıyla indirildi ve hazırlandı.');
            resolve();
          } catch (e) {
            reject(e);
          }
        });
        writer.on('error', reject);
      });

      return this.binaryPath;
    } catch (err) {
      console.error('[MUSIC] yt-dlp indirilirken hata:', err.message);
      return 'yt-dlp';
    }
  }

  // Tüm yt-dlp çağrılarında ortak argümanlar (isteğe bağlı proxy)
  getCommonArgs() {
    const args = [];
    if (process.env.YTDLP_PROXY) args.push('--proxy', process.env.YTDLP_PROXY);
    return args;
  }

  getFfmpegPath() {
    return ffmpegStatic || 'ffmpeg';
  }

  getQueue(guildId) {
    return this.queues.get(guildId);
  }

  // Token olmadan Spotify/YouTube linklerinden başlık çözme (Resmi oEmbed API)
  async resolveLinkMetadata(url) {
    if (/spotify\.com/i.test(url)) {
      try {
        const res = await axios.get(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`, { timeout: 5000 });
        if (res.data && res.data.title) {
          return res.data.title;
        }
      } catch (_) {}
    }

    if (/youtube\.com|youtu\.be/i.test(url)) {
      try {
        const res = await axios.get(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`, { timeout: 5000 });
        if (res.data && res.data.title) {
          return `${res.data.title} ${res.data.author_name || ''}`.trim();
        }
      } catch (_) {}
    }

    return null;
  }

  // Başlıktan gürültüleri ayıklar ve en temiz "Sanatçı Şarkı" terimlerini üretir
  extractSearchQueries(rawTitle) {
    if (!rawTitle) return [];

    let clean = rawTitle.replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}🔴🔥🎵✨⭐📢]/gu, ' ');
    clean = clean.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ');
    clean = clean.replace(/\b\w*VEVO\b/gi, ' ').replace(/\s-\sTopic\b/gi, ' ');
    clean = clean.replace(/\b(canlı yayın|canli yayin|live stream|live|7\/24|official|music video|video|audio|lyrics|lyric|hd|hq|4k)\b/gi, ' ');
    clean = clean.replace(/\s+/g, ' ').trim();

    const parts = clean.split(/\s[|\-–]\s|[|–]/).map(p => p.trim()).filter(p => p.length >= 2);
    const queries = [];

    if (parts.length >= 2) queries.push(`${parts[0]} ${parts[1]}`);
    queries.push(clean.replace(/[|\-–]/g, ' ').replace(/\s+/g, ' ').trim());
    if (parts.length >= 2) queries.push(parts[1]);
    if (parts.length >= 1) queries.push(parts[0]);

    return [...new Set(queries.filter(q => q && q.length > 2))];
  }

  // YouTube engellenirse aynı parçayı SoundCloud'da bulur
  async findSoundCloudAlternative(title) {
    const candidates = this.extractSearchQueries(title);
    for (const cand of candidates) {
      try {
        const res = await this.fetchMetadata(`scsearch1:${cand}`, false);
        if (res && !res.isPlaylist && res.url) return res;
      } catch (_) {}
    }
    return null;
  }

  // Akıllı Arama & Çözme (Playlist, SoundCloud, YouTube, Fallback)
  async searchOrResolve(query) {
    await this.initPromise;

    const isUrl = /^https?:\/\//i.test(query.trim());
    const isPlaylistUrl = isUrl && /[?&]list=/i.test(query.trim());
    const target = query.trim();

    // 1. Durum: Playlist Linki Girilmişse
    if (isPlaylistUrl) {
      try {
        return await this.fetchMetadata(target, true);
      } catch (err) {
        console.log(`[MUSIC] Playlist yüklenirken hata oluştu: ${err.message}`);
      }
    }

    const linkTitle = isUrl ? await this.resolveLinkMetadata(target) : null;

    // 2. Durum: Normal Tekil URL Girilmişse
    if (isUrl) {
      try {
        return await this.fetchMetadata(target, false);
      } catch (err) {
        console.log(`[MUSIC] Link koruması aşılamadı (${err.message}). Başlık çözümleniyor...`);

        if (linkTitle) {
          const alt = await this.findSoundCloudAlternative(linkTitle);
          if (alt) return alt;
        }

        throw new Error('Parça korumaya takıldı ve eşleşme bulunamadı. Lütfen şarkı adını doğrudan yazarak arayın.');
      }
    }

    // 3. Durum: Şarkı Adı Yazılmışsa (Önce SoundCloud, gerekirse YouTube)
    try {
      return await this.fetchMetadata(`scsearch1:${target}`, false);
    } catch (scErr) {
      try {
        return await this.fetchMetadata(`ytsearch1:${target}`, false);
      } catch (_) {
        throw new Error(`Şarkı bulunamadı: ${scErr.message}`);
      }
    }
  }

  fetchMetadata(target, forcePlaylist = false) {
    return new Promise((resolve, reject) => {
      const args = [
        target,
        '--dump-single-json',
        '--flat-playlist',
        '--no-warnings',
        '--skip-download'
      ];

      args.push(...this.getCommonArgs());

      const proc = spawn(this.binaryPath, args);
      let stdout = '';
      let stderr = '';

      proc.stdout.on('data', chunk => { stdout += chunk; });
      proc.stderr.on('data', chunk => { stderr += chunk; });

      proc.on('close', code => {
        if (code !== 0 || !stdout.trim()) {
          return reject(new Error(stderr.trim() || 'Veri alınamadı.'));
        }

        try {
          const data = JSON.parse(stdout);

          // Playlist Tespiti (Arama sorguları playlist SAYILMAZ!)
          const isSearchQuery = /^(scsearch|ytsearch)\d*:/i.test(target);
          if (!isSearchQuery && (forcePlaylist || data._type === 'playlist') && data.entries && data.entries.length > 0) {
            const playlistSongs = data.entries
              .filter(e => e && (e.title || e.url || e.id))
              .map(entry => ({
                title: entry.title || 'Bilinmeyen Başlık',
                url: entry.webpage_url || entry.url || `https://www.youtube.com/watch?v=${entry.id}`,
                duration: entry.duration_string || (entry.duration ? `${Math.floor(entry.duration / 60)}:${('0' + (entry.duration % 60)).slice(-2)}` : 'Bilinmiyor'),
                thumbnail: entry.thumbnail || (entry.thumbnails && entry.thumbnails[0]?.url) || null,
                uploader: entry.uploader || entry.channel || data.uploader || 'Sanatçı',
                id: entry.id,
                isLive: entry.is_live || false
              }));

            return resolve({
              isPlaylist: true,
              title: data.title || 'Oynatma Listesi',
              songs: playlistSongs,
              count: playlistSongs.length,
              url: target
            });
          }

          // Tekil Şarkı:
          const entry = data.entries ? data.entries[0] : data;
          if (!entry) return reject(new Error('Sonuç bulunamadı.'));

          resolve({
            isPlaylist: false,
            title: entry.title || 'Bilinmeyen Başlık',
            url: entry.webpage_url || entry.url || `https://www.youtube.com/watch?v=${entry.id}`,
            duration: entry.duration_string || (entry.duration ? `${Math.floor(entry.duration / 60)}:${('0' + (entry.duration % 60)).slice(-2)}` : 'Canlı Yayın (Radyo)'),
            thumbnail: entry.thumbnail || (entry.thumbnails && entry.thumbnails[0]?.url) || null,
            uploader: entry.uploader || entry.channel || entry.artist || 'Sanatçı / İstasyon',
            id: entry.id,
            isLive: entry.is_live || !entry.duration
          });
        } catch (e) {
          reject(e);
        }
      });
    });
  }

  killFfmpeg(queue) {
    if (queue?.ytdlpProc) {
      try { queue.ytdlpProc.kill('SIGKILL'); } catch (_) {}
      queue.ytdlpProc = null;
    }
    if (queue?.ffmpegProc) {
      try { queue.ffmpegProc.kill('SIGKILL'); } catch (_) {}
      queue.ffmpegProc = null;
    }
  }

  buildFfmpegArgs(filterKey = null) {
    const filterExpr = filterKey ? AUDIO_FILTERS[filterKey] : null;
    const args = ['-loglevel', 'error', '-i', 'pipe:0', '-vn'];
    if (filterExpr) {
      args.push('-af', filterExpr);
    }
    args.push('-c:a', 'libopus', '-b:a', '128k', '-ar', '48000', '-ac', '2', '-f', 'ogg', 'pipe:1');
    return args;
  }

  // yt-dlp -o - | ffmpeg -i pipe:0 -> OggOpus
  // (yt-dlp handles cookies, User-Agent, HLS .m3u8, signatures & retries natively)
  createPipedStream(targetUrl, filterKey = null) {
    const ffmpegPath = this.getFfmpegPath();
    const ytdlpArgs = [
      targetUrl,
      '-f', 'ba/b',
      '--no-playlist',
      '--no-warnings',
      '--no-part',
      '--quiet',
      '-o', '-',
      ...this.getCommonArgs()
    ];
    if (ffmpegPath && ffmpegPath !== 'ffmpeg') {
      ytdlpArgs.push('--ffmpeg-location', ffmpegPath);
    }

    const ytdlpProc = spawn(this.binaryPath, ytdlpArgs, {
      stdio: ['ignore', 'pipe', 'pipe']
    });

    const ffArgs = this.buildFfmpegArgs(filterKey);

    const ffmpegProc = spawn(ffmpegPath, ffArgs, {
      stdio: ['pipe', 'pipe', 'pipe']
    });

    let ytdlpErr = '';
    let ffmpegErr = '';
    ytdlpProc.stderr.on('data', chunk => { ytdlpErr += chunk.toString(); });
    ffmpegProc.stderr.on('data', chunk => { ffmpegErr += chunk.toString(); });

    ytdlpProc.stdout.pipe(ffmpegProc.stdin);
    ffmpegProc.stdin.on('error', () => {});

    ytdlpProc.on('error', err => console.error('[YT-DLP Process Error]', err.message));
    ffmpegProc.on('error', err => console.error('[FFMPEG Process Error]', err.message));

    ytdlpProc.on('close', code => {
      if (code && code !== 0) {
        console.error(`[YT-DLP Exit ${code}]`, ytdlpErr.trim().slice(0, 300));
      }
      try { ffmpegProc.stdin.end(); } catch (_) {}
    });

    ffmpegProc.on('close', code => {
      if (code && code !== 0 && ffmpegErr.trim()) {
        console.error(`[FFMPEG Exit ${code}]`, ffmpegErr.trim().slice(0, 300));
      }
    });

    return { stream: ffmpegProc.stdout, ytdlpProc, ffmpegProc };
  }

  // Şimdi Çalıyor Embed'ini Üretir
  getNowPlayingEmbed(guildId) {
    const queue = this.queues.get(guildId);
    if (!queue || !queue.songs || !queue.songs[0]) return null;

    const song = queue.songs[0];
    const isPaused = queue.paused;
    const isLoop = queue.loop;
    const filterText = queue.filter && AUDIO_FILTERS[queue.filter]
      ? `, filtre: ${FILTER_LABELS[queue.filter]}`
      : '';

    return new EmbedBuilder()
      .setColor(isPaused ? '#FFAA00' : '#5865F2')
      .setTitle(song.isLive ? 'Canlı Yayın' : (isPaused ? 'Duraklatıldı' : 'Şimdi Çalıyor'))
      .setDescription(`[**${song.title}**](${song.url})`)
      .addFields(
        { name: 'Süre', value: `\`${song.duration}\``, inline: true },
        { name: 'Ekleyen', value: `<@${song.requesterId}>`, inline: true },
        { name: 'Kanal', value: `\`${song.uploader}\``, inline: true }
      )
      .setThumbnail(song.thumbnail)
      .setFooter({ text: `Döngü: ${isLoop ? 'Açık' : 'Kapalı'}, sırada: ${queue.songs.length - 1} parça${filterText}` });
  }

  // Şarkı Sırası Embed'ini Üretir
  getQueueEmbed(guildId) {
    return this.getQueuePageEmbed(guildId, 1);
  }

  getQueuePageEmbed(guildId, page = 1) {
    const queue = this.queues.get(guildId);
    if (!queue || !queue.songs || queue.songs.length === 0) return null;

    const currentSong = queue.songs[0];
    const upcomingAll = queue.songs.slice(1);
    const perPage = 10;
    const totalPages = Math.max(1, Math.ceil(upcomingAll.length / perPage));
    const safePage = Math.max(1, Math.min(totalPages, Math.floor(page || 1)));
    const startIdx = (safePage - 1) * perPage;
    const slice = upcomingAll.slice(startIdx, startIdx + perPage);

    let description = `**Şu an çalan:**\n[${currentSong.title}](${currentSong.url}) | \`${currentSong.duration}\`\n\n**Sıradaki şarkılar:**\n`;

    if (slice.length > 0) {
      slice.forEach((s, idx) => {
        description += `${startIdx + idx + 1}. [${s.title}](${s.url}) | \`${s.duration}\`\n`;
      });
    } else {
      description += 'Sırada başka şarkı yok.';
    }

    const filterText = queue.filter && AUDIO_FILTERS[queue.filter]
      ? `, filtre: ${FILTER_LABELS[queue.filter]}`
      : '';

    return new EmbedBuilder()
      .setColor('#5865F2')
      .setTitle(`Şarkı Kuyruğu (${queue.songs.length} parça)`)
      .setDescription(description.slice(0, 4000))
      .setFooter({ text: `Sayfa ${safePage}/${totalPages}, döngü: ${queue.loop ? 'Açık' : 'Kapalı'}${filterText}` });
  }

  // Buton Satırını Üretir
  getControlRow(queue, isShowingQueue = false) {
    const isPaused = queue ? queue.paused : false;
    const isLoop = queue ? queue.loop : false;

    if (isShowingQueue) {
      return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('music_back_nowplaying')
          .setLabel('Şimdi Çalıyor')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId('music_skip')
          .setLabel('Geç')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('music_stop')
          .setLabel('Durdur')
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId('music_loop')
          .setLabel(isLoop ? 'Döngü Açık' : 'Döngü Kapalı')
          .setStyle(isLoop ? ButtonStyle.Success : ButtonStyle.Secondary)
      );
    }

    return new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('music_toggle_pause')
        .setLabel(isPaused ? 'Devam Et' : 'Duraklat')
        .setStyle(isPaused ? ButtonStyle.Success : ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId('music_skip')
        .setLabel('Geç')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('music_stop')
        .setLabel('Durdur')
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId('music_loop')
        .setLabel(isLoop ? 'Döngü Açık' : 'Döngü Kapalı')
        .setStyle(isLoop ? ButtonStyle.Success : ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('music_queue')
        .setLabel('Sıra')
        .setStyle(ButtonStyle.Secondary)
    );
  }

  // Ortak Kuyruk Kurucu
  getOrCreateQueue(guild, channel, textChannel) {
    let queue = this.queues.get(guild.id);
    if (!queue) {
      console.log(`[MUSIC] Ses kanalına bağlanılıyor: ${channel.name} (${channel.id})`);
      const connection = joinVoiceChannel({
        channelId: channel.id,
        guildId: guild.id,
        adapterCreator: guild.voiceAdapterCreator,
        selfDeaf: true,
        selfMute: false
      });

      const player = createAudioPlayer();

      queue = {
        guildId: guild.id,
        voiceChannel: channel,
        textChannel: textChannel,
        connection: connection,
        player: player,
        songs: [],
        paused: false,
        loop: false,
        filter: null,
        nowPlayingMsg: null,
        isShowingQueue: false,
        ytdlpProc: null,
        ffmpegProc: null
      };

      this.queues.set(guild.id, queue);
      connection.subscribe(player);

      connection.on('error', err => {
        console.error(`[MUSIC] Ses Bağlantı Hatası [${guild.id}]:`, err.message);
      });

      connection.on('stateChange', (oldState, newState) => {
        console.log(`[MUSIC] Ses Bağlantı Durumu [${guild.id}]: ${oldState.status} -> ${newState.status}`);
      });

      player.on('stateChange', (oldState, newState) => {
        console.log(`[MUSIC] Player Durumu [${guild.id}]: ${oldState.status} -> ${newState.status}`);
      });

      player.on(AudioPlayerStatus.Idle, () => {
        if (queue.loop && queue.songs[0]) {
          this.executePlay(guild.id, queue.songs[0]);
        } else {
          queue.songs.shift();
          if (queue.songs.length > 0) {
            this.executePlay(guild.id, queue.songs[0]);
          } else {
            setTimeout(() => {
              const currentQueue = this.queues.get(guild.id);
              if (currentQueue && currentQueue.songs.length === 0) {
                if (currentQueue.connection) currentQueue.connection.destroy();
                this.queues.delete(guild.id);
                if (currentQueue.nowPlayingMsg) {
                  currentQueue.nowPlayingMsg.edit({
                    embeds: [
                      new EmbedBuilder()
                        .setColor('#FF9900')
                        .setDescription('Şarkı listesi bittiği için ses kanalından çıkıldı.')
                    ],
                    components: []
                  }).catch(() => {});
                }
              }
            }, 60000);
          }
        }
      });

      player.on('error', error => {
        console.error('[AudioPlayer Error]', error.message);
        queue.songs.shift();
        if (queue.songs.length > 0) {
          this.executePlay(guild.id, queue.songs[0]);
        }
      });

      connection.on(VoiceConnectionStatus.Disconnected, () => {
        console.log(`[MUSIC] Ses bağlantısı kesildi: ${guild.id}`);
        this.killFfmpeg(queue);
        this.queues.delete(guild.id);
      });
    }
    return queue;
  }

  // Tekil Şarkı Oynatma
  async play(guild, channel, textChannel, song) {
    const queue = this.getOrCreateQueue(guild, channel, textChannel);
    queue.songs.push(song);

    if (queue.songs.length === 1) {
      await this.executePlay(guild.id, song);
      return { status: 'playing', song };
    } else {
      this.refreshNowPlayingMessage(guild.id);
      return { status: 'queued', song, position: queue.songs.length - 1 };
    }
  }

  // Playlist Oynatma
  async playPlaylist(guild, channel, textChannel, songs, playlistTitle, requesterId) {
    const queue = this.getOrCreateQueue(guild, channel, textChannel);
    const wasEmpty = queue.songs.length === 0;

    const formattedSongs = songs.map(s => ({
      ...s,
      requesterId: requesterId
    }));

    queue.songs.push(...formattedSongs);

    if (wasEmpty && queue.songs.length > 0) {
      await this.executePlay(guild.id, queue.songs[0]);
    } else {
      this.refreshNowPlayingMessage(guild.id);
    }

    return {
      status: wasEmpty ? 'playing_playlist' : 'queued_playlist',
      count: formattedSongs.length,
      firstSong: formattedSongs[0]
    };
  }

  // Mevcut mesajı güncelle
  async refreshNowPlayingMessage(guildId) {
    const queue = this.queues.get(guildId);
    if (!queue || !queue.nowPlayingMsg) return;

    try {
      const embed = queue.isShowingQueue ? this.getQueueEmbed(guildId) : this.getNowPlayingEmbed(guildId);
      const row = this.getControlRow(queue, queue.isShowingQueue);
      if (embed) {
        await queue.nowPlayingMsg.edit({ embeds: [embed], components: [row] }).catch(() => {});
      }
    } catch (_) {}
  }

  // Şarkıyı ses kanalında oynatır
  async executePlay(guildId, song) {
    const queue = this.queues.get(guildId);
    if (!queue || !song) return;

    try {
      // 1. ADIM: Discord Ses Bağlantısının "Ready" (Hazır) olmasını bekle!
      // (Render.com ve bulut sunucularında UDP el sıkışması tamamlanmadan ses gönderilirse ses boşluğa gider!)
      try {
        await entersState(queue.connection, VoiceConnectionStatus.Ready, 20_000);
      } catch (connErr) {
        console.error('[MUSIC] Ses bağlantısı Ready durumuna geçemedi:', connErr.message);
        throw new Error('Ses sunucusuna bağlanılamadı (UDP zaman aşımı).');
      }

      // 2. ADIM: yt-dlp -o - | ffmpeg -i pipe:0 ile doğrudan OggOpus akışı başlat
      await this.initPromise;
      console.log(`[MUSIC] Akış başlatılıyor [${guildId}]: ${song.url} (filtre: ${queue.filter || 'kapali'})`);

      this.killFfmpeg(queue);
      const { stream, ytdlpProc, ffmpegProc } = this.createPipedStream(song.url, queue.filter);
      queue.ytdlpProc = ytdlpProc;
      queue.ffmpegProc = ffmpegProc;

      const resource = createAudioResource(stream, {
        inputType: StreamType.OggOpus
      });

      queue.player.play(resource);
      queue.paused = false;
      queue.isShowingQueue = false;

      const embed = this.getNowPlayingEmbed(guildId);
      const row = this.getControlRow(queue, false);

      if (queue.nowPlayingMsg) {
        try {
          await queue.nowPlayingMsg.edit({ embeds: [embed], components: [row] });
          return;
        } catch (_) {
          queue.nowPlayingMsg = null;
        }
      }

      queue.nowPlayingMsg = await queue.textChannel.send({
        embeds: [embed],
        components: [row]
      }).catch(() => null);

    } catch (error) {
      console.error('[ExecutePlay Error]', error);
      const isBotBlock = /sign in|not a bot|cookies/i.test(error.message || '');
      const friendly = isBotBlock
        ? 'Bu parça YouTube tarafından sunucuya kapatıldı ve alternatif kaynak bulunamadı. Şarkıyı adıyla yazıp aramayı dene.'
        : `Şarkı çalınırken hata oluştu: ${String(error.message).slice(0, 200)}`;
      queue.textChannel.send(friendly).catch(() => {});

      queue.songs.shift();
      if (queue.songs.length > 0) {
        this.executePlay(guildId, queue.songs[0]);
      } else {
        if (queue.nowPlayingMsg) {
          queue.nowPlayingMsg.edit({ components: [] }).catch(() => {});
        }
        setTimeout(() => {
          const currentQueue = this.queues.get(guildId);
          if (currentQueue && currentQueue.songs.length === 0) {
            if (currentQueue.connection) currentQueue.connection.destroy();
            this.queues.delete(guildId);
          }
        }, 15000);
      }
    }
  }

  async setFilter(guildId, filterKey) {
    const queue = this.queues.get(guildId);
    if (!queue || !queue.songs?.length) return false;
    queue.filter = filterKey && AUDIO_FILTERS[filterKey] ? filterKey : null;
    await this.executePlay(guildId, queue.songs[0]);
    return true;
  }

  shuffleQueue(guildId) {
    const queue = this.queues.get(guildId);
    if (!queue || !queue.songs || queue.songs.length <= 2) return 0;
    const upcoming = queue.songs.slice(1);
    for (let i = upcoming.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [upcoming[i], upcoming[j]] = [upcoming[j], upcoming[i]];
    }
    queue.songs = [queue.songs[0], ...upcoming];
    this.refreshNowPlayingMessage(guildId);
    return upcoming.length;
  }

  removeQueueItem(guildId, position) {
    const queue = this.queues.get(guildId);
    if (!queue || !queue.songs) return null;
    const idx = Math.floor(Number(position));
    if (!Number.isInteger(idx) || idx < 1 || idx >= queue.songs.length) return null;
    const [removed] = queue.songs.splice(idx, 1);
    this.refreshNowPlayingMessage(guildId);
    return removed || null;
  }

  clearUpcoming(guildId) {
    const queue = this.queues.get(guildId);
    if (!queue || !queue.songs || queue.songs.length <= 1) return 0;
    const count = queue.songs.length - 1;
    queue.songs.length = 1;
    this.refreshNowPlayingMessage(guildId);
    return count;
  }

  skip(guildId) {
    const queue = this.queues.get(guildId);
    if (!queue) return false;
    queue.player.stop();
    return true;
  }

  stop(guildId) {
    const queue = this.queues.get(guildId);
    if (!queue) return false;
    queue.songs = [];
    this.killFfmpeg(queue);
    queue.player.stop();
    if (queue.connection) {
      queue.connection.destroy();
    }
    if (queue.nowPlayingMsg) {
      queue.nowPlayingMsg.edit({
        embeds: [
          new EmbedBuilder()
            .setColor('#ED4245')
            .setDescription('Müzik durduruldu ve ses kanalından çıkıldı.')
        ],
        components: []
      }).catch(() => {});
    }
    this.queues.delete(guildId);
    return true;
  }

  togglePause(guildId) {
    const queue = this.queues.get(guildId);
    if (!queue) return null;
    if (queue.paused) {
      queue.player.unpause();
      queue.paused = false;
    } else {
      queue.player.pause();
      queue.paused = true;
    }
    return queue.paused;
  }

  toggleLoop(guildId) {
    const queue = this.queues.get(guildId);
    if (!queue) return null;
    queue.loop = !queue.loop;
    return queue.loop;
  }
}

module.exports = new MusicManager();
