const crypto = require("crypto");
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} = require("discord.js");

const INVITE_TIMEOUT_MS = 60 * 1000;
const XOX_TURN_TIMEOUT_MS = 90 * 1000;
const DUEL_TURN_TIMEOUT_MS = 60 * 1000;
const REMATCH_TIMEOUT_MS = 60 * 1000;
const MAX_ACTIVE_GAMES_PER_USER = 2;

const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

const DIFFICULTY_LABELS = {
  easy: "Kolay",
  medium: "Orta",
  hard: "Zor (Yenilmez)",
};

const activeGames = new Map();

function generateGameId() {
  let id;
  do {
    id = crypto.randomBytes(4).toString("hex");
  } while (activeGames.has(id));
  return id;
}

function countUserActiveGames(guildId, userId) {
  let count = 0;
  for (const game of activeGames.values()) {
    if (game.guildId !== guildId) continue;
    if (game.status !== "invite" && game.status !== "playing") continue;
    if (game.p1.id === userId || game.p2.id === userId) count++;
  }
  return count;
}

function canStartGame(guildId, p1Id, p2Id, isBot) {
  if (countUserActiveGames(guildId, p1Id) >= MAX_ACTIVE_GAMES_PER_USER) {
    return "🚫 | Aynı anda en fazla **2 aktif** oyunun olabilir. Önce mevcut oyununu bitir veya pes et.";
  }
  if (!isBot && countUserActiveGames(guildId, p2Id) >= MAX_ACTIVE_GAMES_PER_USER) {
    return "🚫 | Rakibinin zaten **2 aktif** oyunu var. Biraz sonra tekrar dene.";
  }
  return null;
}

function clearGameTimer(game) {
  if (game.timer) {
    clearTimeout(game.timer);
    game.timer = null;
  }
}

function setGameTimer(game, ms, onExpire) {
  clearGameTimer(game);
  const timer = setTimeout(async () => {
    game.timer = null;
    if (!activeGames.has(game.id)) return;
    try {
      await onExpire();
    } catch (err) {
      console.error(`[GAMES TIMER] ${game.type}/${game.id}:`, err.message);
    }
  }, ms);
  if (typeof timer.unref === "function") timer.unref();
  game.timer = timer;
}

function deleteGame(game) {
  clearGameTimer(game);
  activeGames.delete(game.id);
}

function disableRows(rows) {
  return rows.map((row) => {
    const newRow = new ActionRowBuilder();
    for (const comp of row.components) {
      newRow.addComponents(ButtonBuilder.from(comp).setDisabled(true));
    }
    return newRow;
  });
}

function makeUserSnapshot(user) {
  return {
    id: user.id,
    username: user.username || user.globalName || "Oyuncu",
    displayName: user.globalName || user.username || "Oyuncu",
  };
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function formatBar(current, max, filledEmoji, emptyEmoji, length = 10) {
  const clamped = Math.max(0, Math.min(max, current));
  const filled = max > 0 ? Math.round((clamped / max) * length) : 0;
  return filledEmoji.repeat(filled) + emptyEmoji.repeat(Math.max(0, length - filled));
}

function formatHpBar(hp, maxHp = 100) {
  const ratio = hp / maxHp;
  const color = ratio > 0.5 ? "🟩" : ratio >= 0.25 ? "🟨" : "🟥";
  return formatBar(hp, maxHp, color, "⬜", 10);
}

// ======================= XOX (TIC-TAC-TOE) =======================

function evaluateXoxBoard(board) {
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line };
    }
  }
  if (board.every((cell) => cell !== null)) {
    return { winner: "draw", line: null };
  }
  return { winner: null, line: null };
}

function getAvailableMoves(board) {
  const moves = [];
  for (let i = 0; i < board.length; i++) {
    if (board[i] === null) moves.push(i);
  }
  return moves;
}

function findImmediateMove(board, mark) {
  for (const move of getAvailableMoves(board)) {
    board[move] = mark;
    const res = evaluateXoxBoard(board);
    board[move] = null;
    if (res.winner === mark) return move;
  }
  return -1;
}

function minimax(board, depth, isMaximizing) {
  const { winner } = evaluateXoxBoard(board);
  if (winner === "O") return 10 - depth;
  if (winner === "X") return depth - 10;
  if (winner === "draw") return 0;

  const moves = getAvailableMoves(board);
  if (isMaximizing) {
    let best = -Infinity;
    for (const move of moves) {
      board[move] = "O";
      const score = minimax(board, depth + 1, false);
      board[move] = null;
      if (score > best) best = score;
    }
    return best;
  } else {
    let best = Infinity;
    for (const move of moves) {
      board[move] = "X";
      const score = minimax(board, depth + 1, true);
      board[move] = null;
      if (score < best) best = score;
    }
    return best;
  }
}

function getBestMinimaxMove(board) {
  const moves = getAvailableMoves(board);
  if (!moves.length) return -1;

  // Prefer center then corners when scores tie
  const priority = [4, 0, 2, 6, 8, 1, 3, 5, 7];
  let bestScore = -Infinity;
  let bestMove = moves[0];

  for (const move of priority) {
    if (board[move] !== null) continue;
    board[move] = "O";
    const score = minimax(board, 1, false);
    board[move] = null;
    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }
  return bestMove;
}

function computeBotMove(board, difficulty = "medium") {
  const moves = getAvailableMoves(board);
  if (!moves.length) return -1;

  if (difficulty === "easy") {
    return moves[randomInt(0, moves.length - 1)];
  }

  if (difficulty === "hard") {
    return getBestMinimaxMove([...board]);
  }

  // medium: always take win or block, else 60% optimal / 40% random
  const copy = [...board];
  const winMove = findImmediateMove(copy, "O");
  if (winMove !== -1) return winMove;
  const blockMove = findImmediateMove(copy, "X");
  if (blockMove !== -1) return blockMove;

  if (Math.random() < 0.6) {
    return getBestMinimaxMove(copy);
  }
  return moves[randomInt(0, moves.length - 1)];
}

function buildInviteComponents(type, gameId) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`game_${type}_${gameId}_accept`)
        .setLabel("Kabul Et")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`game_${type}_${gameId}_decline`)
        .setLabel("Reddet")
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(`game_${type}_${gameId}_cancel`)
        .setLabel("İptal")
        .setStyle(ButtonStyle.Secondary)
    ),
  ];
}

function renderXoxView(game) {
  const modeLabel = game.isBot
    ? `Bot (${DIFFICULTY_LABELS[game.difficulty] || "Orta"})`
    : "Oyuncuya Karşı (PvP)";

  if (game.status === "invite") {
    const embed = new EmbedBuilder()
      .setColor("#3B82F6")
      .setTitle("❌⭕ XOX Düello Daveti")
      .setDescription(
        `<@${game.p1.id}>, <@${game.p2.id}> kullanıcısını **XOX** maçına davet etti!\n\n` +
        `• **Mod:** ${modeLabel}\n` +
        `• **Süre:** <t:${Math.floor((Date.now() + INVITE_TIMEOUT_MS) / 1000)}:R> dolacak.`
      )
      .setTimestamp();
    return { embeds: [embed], components: buildInviteComponents("xox", game.id) };
  }

  const winLineSet = new Set(game.winLine || []);
  const rows = [];

  for (let r = 0; r < 3; r++) {
    const row = new ActionRowBuilder();
    for (let c = 0; c < 3; c++) {
      const idx = r * 3 + c;
      const cell = game.board[idx];
      const btn = new ButtonBuilder().setCustomId(`game_xox_${game.id}_c${idx}`);

      if (cell === "X") {
        btn.setLabel("❌");
        btn.setStyle(winLineSet.has(idx) ? ButtonStyle.Success : ButtonStyle.Primary);
        btn.setDisabled(true);
      } else if (cell === "O") {
        btn.setLabel("⭕");
        btn.setStyle(winLineSet.has(idx) ? ButtonStyle.Success : ButtonStyle.Danger);
        btn.setDisabled(true);
      } else {
        btn.setLabel("·");
        btn.setStyle(ButtonStyle.Secondary);
        btn.setDisabled(game.status !== "playing");
      }
      row.addComponents(btn);
    }
    rows.push(row);
  }

  if (game.status === "playing") {
    rows.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`game_xox_${game.id}_forfeit`)
          .setLabel("Pes Et")
          .setEmoji("🏳️")
          .setStyle(ButtonStyle.Secondary)
      )
    );
  } else if (game.allowRematch) {
    rows.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`game_xox_${game.id}_rematch`)
          .setLabel("Tekrar Oyna")
          .setEmoji("🔄")
          .setStyle(ButtonStyle.Success)
      )
    );
  }

  const currentMark = game.turn === "p1" ? "❌" : "⭕";
  const currentPlayer = game[game.turn];
  let color = "#2B2D31";
  let statusText = `Sıra: <@${currentPlayer.id}> (${currentMark})`;

  if (game.status === "finished") {
    if (game.winner === "draw") {
      color = "#F59E0B";
      statusText = "🤝 **Oyun berabere bitti!**";
    } else if (game.finishReason === "forfeit") {
      color = "#10B981";
      statusText = `🏳️ <@${game.loser.id}> pes etti! Kazanan: <@${game.winner.id}>`;
    } else if (game.finishReason === "timeout") {
      color = "#F43F5E";
      statusText = `⌛ Süre doldu! Kazanan: <@${game.winner.id}>`;
    } else {
      color = "#10B981";
      const mark = game.winner.id === game.p1.id ? "❌" : "⭕";
      statusText = `🏆 **Tebrikler <@${game.winner.id}> (${mark}) kazandı!**`;
    }
  } else if (game.status === "cancelled") {
    color = "#64748B";
    statusText = game.cancelText || "Oyun iptal edildi.";
  }

  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle("❌⭕ XOX (Tic-Tac-Toe)")
    .setDescription(
      `❌ <@${game.p1.id}>  **vs**  ⭕ <@${game.p2.id}>\n` +
      `**Mod:** ${modeLabel}\n\n${statusText}`
    )
    .setTimestamp();

  return { embeds: [embed], components: rows };
}

async function expireMessage(game, text) {
  deleteGame(game);
  if (!game.message) return;
  const payload =
    game.type === "xox"
      ? (() => {
          game.status = "cancelled";
          game.cancelText = text;
          game.allowRematch = false;
          return renderXoxView(game);
        })()
      : (() => {
          game.status = "cancelled";
          game.cancelText = text;
          game.allowRematch = false;
          return renderDuelView(game);
        })();
  payload.components = disableRows(payload.components);
  await game.message.edit(payload).catch(() => {});
}

function scheduleXoxTurnTimeout(game) {
  setGameTimer(game, XOX_TURN_TIMEOUT_MS, async () => {
    if (game.status !== "playing") return;
    const loserKey = game.turn;
    const winnerKey = loserKey === "p1" ? "p2" : "p1";
    game.status = "finished";
    game.winner = game[winnerKey];
    game.loser = game[loserKey];
    game.finishReason = "timeout";
    game.allowRematch = false;
    deleteGame(game);
    if (game.message) {
      await game.message.edit(renderXoxView(game)).catch(() => {});
    }
  });
}

function scheduleRematchTimeout(game) {
  setGameTimer(game, REMATCH_TIMEOUT_MS, async () => {
    if (game.status !== "finished") return;
    game.allowRematch = false;
    deleteGame(game);
    if (game.message) {
      const payload = game.type === "xox" ? renderXoxView(game) : renderDuelView(game);
      await game.message.edit(payload).catch(() => {});
    }
  });
}

async function createXoxGame(client, interaction, opponentUser, difficulty = "medium") {
  const isBot = !opponentUser || opponentUser.id === client.user.id;
  if (!isBot && opponentUser.id === interaction.user.id) {
    return interaction.reply({ content: "🚫 | Kendinle XOX oynayamazsın!", ephemeral: true });
  }
  if (!isBot && opponentUser.bot) {
    return interaction.reply({
      content: "🚫 | Başka botlarla oynayamazsın. Bot'a karşı oynamak için rakip seçme veya beni seç.",
      ephemeral: true,
    });
  }

  const limitErr = canStartGame(
    interaction.guildId,
    interaction.user.id,
    isBot ? client.user.id : opponentUser.id,
    isBot
  );
  if (limitErr) {
    return interaction.reply({ content: limitErr, ephemeral: true });
  }

  const game = {
    id: generateGameId(),
    type: "xox",
    guildId: interaction.guildId,
    channelId: interaction.channelId,
    p1: makeUserSnapshot(interaction.user),
    p2: makeUserSnapshot(isBot ? client.user : opponentUser),
    isBot,
    difficulty: DIFFICULTY_LABELS[difficulty] ? difficulty : "medium",
    board: Array(9).fill(null),
    turn: "p1",
    lastStarter: "p1",
    status: isBot ? "playing" : "invite",
    winner: null,
    loser: null,
    winLine: null,
    finishReason: null,
    allowRematch: true,
    busy: false,
    timer: null,
    message: null,
  };

  activeGames.set(game.id, game);
  const reply = await interaction.reply({ ...renderXoxView(game), fetchReply: true });
  game.message = reply;

  if (isBot) {
    scheduleXoxTurnTimeout(game);
  } else {
    setGameTimer(game, INVITE_TIMEOUT_MS, () =>
      expireMessage(game, "⌛ | Davet süresi dolduğu için XOX karşılaşması iptal edildi.")
    );
  }
  return reply;
}

async function handleXoxButton(interaction, game, action) {
  const userId = interaction.user.id;
  const isParticipant = userId === game.p1.id || (!game.isBot && userId === game.p2.id);

  if (game.status === "invite") {
    if (action === "accept") {
      if (userId !== game.p2.id) {
        return interaction.reply({ content: "🚫 | Bu daveti yalnızca davet edilen kişi kabul edebilir.", ephemeral: true });
      }
      game.status = "playing";
      const starter = Math.random() < 0.5 ? "p1" : "p2";
      game.turn = starter;
      game.lastStarter = starter;
      scheduleXoxTurnTimeout(game);
      return interaction.update(renderXoxView(game)).catch(() => {});
    }
    if (action === "decline") {
      if (userId !== game.p2.id) {
        return interaction.reply({ content: "🚫 | Bu daveti yalnızca davet edilen kişi reddedebilir.", ephemeral: true });
      }
      game.status = "cancelled";
      game.cancelText = `❌ <@${game.p2.id}> XOX davetini reddetti.`;
      game.allowRematch = false;
      deleteGame(game);
      return interaction.update(renderXoxView(game)).catch(() => {});
    }
    if (action === "cancel") {
      if (userId !== game.p1.id) {
        return interaction.reply({ content: "🚫 | Daveti yalnızca gönderen kişi iptal edebilir.", ephemeral: true });
      }
      game.status = "cancelled";
      game.cancelText = `🚫 <@${game.p1.id}> XOX davetini iptal etti.`;
      game.allowRematch = false;
      deleteGame(game);
      return interaction.update(renderXoxView(game)).catch(() => {});
    }
    return interaction.deferUpdate().catch(() => {});
  }

  if (action === "rematch") {
    if (!isParticipant) {
      return interaction.reply({ content: "🚫 | Bu oyunun rövanşını yalnızca oyuncular başlatabilir.", ephemeral: true });
    }
    if (game.status !== "finished" || !game.allowRematch) {
      return interaction.reply({ content: "⌛ | Rövanş süresi dolmuş.", ephemeral: true });
    }
    game.board = Array(9).fill(null);
    game.winner = null;
    game.loser = null;
    game.winLine = null;
    game.finishReason = null;
    game.status = "playing";
    game.allowRematch = true;
    const nextStarter = game.isBot ? "p1" : game.lastStarter === "p1" ? "p2" : "p1";
    game.turn = nextStarter;
    game.lastStarter = nextStarter;
    scheduleXoxTurnTimeout(game);
    return interaction.update(renderXoxView(game)).catch(() => {});
  }

  if (game.status !== "playing") {
    return interaction.reply({ content: "⌛ | Bu karşılaşma sona ermiş.", ephemeral: true });
  }

  if (action === "forfeit") {
    if (!isParticipant) {
      return interaction.reply({ content: "🚫 | Bu oyunda değilsin.", ephemeral: true });
    }
    const loserKey = userId === game.p1.id ? "p1" : "p2";
    const winnerKey = loserKey === "p1" ? "p2" : "p1";
    game.status = "finished";
    game.winner = game[winnerKey];
    game.loser = game[loserKey];
    game.finishReason = "forfeit";
    scheduleRematchTimeout(game);
    return interaction.update(renderXoxView(game)).catch(() => {});
  }

  if (!action.startsWith("c")) {
    return interaction.deferUpdate().catch(() => {});
  }

  const idx = Number(action.slice(1));
  if (!Number.isInteger(idx) || idx < 0 || idx > 8) {
    return interaction.deferUpdate().catch(() => {});
  }

  if (!isParticipant) {
    return interaction.reply({ content: "🚫 | Bu oyunun oyuncusu değilsin.", ephemeral: true });
  }
  if (game[game.turn].id !== userId) {
    return interaction.reply({ content: "⏳ | Şu an senin sıran değil!", ephemeral: true });
  }
  if (game.board[idx] !== null) {
    return interaction.reply({ content: "🚫 | Bu kare zaten dolu!", ephemeral: true });
  }

  const playerMark = game.turn === "p1" ? "X" : "O";
  game.board[idx] = playerMark;

  let evalRes = evaluateXoxBoard(game.board);
  if (evalRes.winner) {
    game.status = "finished";
    game.winLine = evalRes.line;
    game.finishReason = evalRes.winner === "draw" ? "draw" : "win";
    game.winner = evalRes.winner === "draw" ? "draw" : game[game.turn];
    scheduleRematchTimeout(game);
    return interaction.update(renderXoxView(game)).catch(() => {});
  }

  // Switch turn
  game.turn = game.turn === "p1" ? "p2" : "p1";

  // Bot reply immediately in same update
  if (game.isBot && game.turn === "p2") {
    const botIdx = computeBotMove(game.board, game.difficulty);
    if (botIdx !== -1) {
      game.board[botIdx] = "O";
      evalRes = evaluateXoxBoard(game.board);
      if (evalRes.winner) {
        game.status = "finished";
        game.winLine = evalRes.line;
        game.finishReason = evalRes.winner === "draw" ? "draw" : "win";
        game.winner = evalRes.winner === "draw" ? "draw" : game.p2;
        scheduleRematchTimeout(game);
        return interaction.update(renderXoxView(game)).catch(() => {});
      }
      game.turn = "p1";
    }
  }

  scheduleXoxTurnTimeout(game);
  return interaction.update(renderXoxView(game)).catch(() => {});
}

// ======================= TACTICAL DUEL (/duello) =======================

function createFreshFighter() {
  return {
    hp: 100,
    maxHp: 100,
    energy: 0,
    maxEnergy: 100,
    shield: false,
    defendedLastTurn: false,
  };
}

function resolveDuelAction(attacker, defender, attackerName, defenderName, action) {
  // Attacker's previous-turn shield expires when their next turn resolves
  // (also cleared when turn starts; this guarantees pure function safety in tests).
  attacker.shield = false;

  if (action === "defend") {
    if (attacker.defendedLastTurn) {
      return { ok: false, error: "Arka arkaya iki tur savunma yapamazsın!" };
    }
    const heal = randomInt(8, 14);
    const oldHp = attacker.hp;
    attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
    const gainedHp = attacker.hp - oldHp;
    attacker.energy = Math.min(attacker.maxEnergy, attacker.energy + 35);
    attacker.shield = true;
    attacker.defendedLastTurn = true;
    return {
      ok: true,
      log: `🛡️ **${attackerName}** kalkan açtı (+${gainedHp} HP, +35⚡)`,
    };
  }

  attacker.defendedLastTurn = false;

  if (action === "ulti") {
    if (attacker.energy < 100) {
      return { ok: false, error: "Ulti için 100⚡ enerji gerekiyor!" };
    }
    attacker.energy = 0;
    const dmg = randomInt(35, 45);
    const hadShield = defender.shield;
    defender.shield = false;
    defender.hp = Math.max(0, defender.hp - dmg);
    const pierceNote = hadShield ? " *(kalkanı deldi!)*" : "";
    return {
      ok: true,
      log: `🔥 **${attackerName}** ULTİ kullandı! **${defenderName}** -${dmg} HP${pierceNote}`,
    };
  }

  if (action === "quick") {
    attacker.energy = Math.min(attacker.maxEnergy, attacker.energy + 25);
    const hit = Math.random() < 0.95;
    if (!hit) {
      return { ok: true, log: `💨 **${attackerName}** hızlı saldırdı ama **${defenderName}** sıyrıldı! (+25⚡)` };
    }
    let dmg = randomInt(14, 22);
    const crit = Math.random() < 0.15;
    if (crit) dmg = Math.round(dmg * 1.5);
    const shielded = defender.shield;
    if (shielded) {
      dmg = Math.round(dmg * 0.4);
      defender.shield = false;
    }
    defender.hp = Math.max(0, defender.hp - dmg);
    const tags = [];
    if (crit) tags.push("KRİTİK");
    if (shielded) tags.push("kalkanlı -%60");
    const suffix = tags.length ? ` *(${tags.join(", ")})*` : "";
    return {
      ok: true,
      log: `⚔️ **${attackerName}** hızlı saldırı: **-${dmg} HP**${suffix} (+25⚡)`,
    };
  }

  if (action === "heavy") {
    attacker.energy = Math.min(attacker.maxEnergy, attacker.energy + 20);
    const hit = Math.random() < 0.65;
    if (!hit) {
      return { ok: true, log: `💨 **${attackerName}** ağır darbe denedi ama ıskaladı! (+20⚡)` };
    }
    let dmg = randomInt(25, 38);
    const crit = Math.random() < 0.15;
    if (crit) dmg = Math.round(dmg * 1.4);
    const shielded = defender.shield;
    if (shielded) {
      dmg = Math.round(dmg * 0.4);
      defender.shield = false;
    }
    defender.hp = Math.max(0, defender.hp - dmg);
    const tags = [];
    if (crit) tags.push("KRİTİK");
    if (shielded) tags.push("kalkanlı -%60");
    const suffix = tags.length ? ` *(${tags.join(", ")})*` : "";
    return {
      ok: true,
      log: `🪓 **${attackerName}** ağır darbe: **-${dmg} HP**${suffix} (+20⚡)`,
    };
  }

  return { ok: false, error: "Geçersiz hamle." };
}

function chooseDuelBotAction(botState, playerState) {
  if (botState.energy >= 100) return "ulti";
  if (botState.hp <= 30 && !botState.defendedLastTurn && Math.random() < 0.65) return "defend";
  if (playerState.hp <= 22) return "quick";
  if (!botState.defendedLastTurn && botState.energy < 65 && Math.random() < 0.25) return "defend";
  return Math.random() < 0.55 ? "quick" : "heavy";
}

function buildDuelActionRows(game) {
  if (game.status === "invite") {
    return buildInviteComponents("duel", game.id);
  }
  if (game.status !== "playing") {
    if (game.allowRematch) {
      return [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`game_duel_${game.id}_rematch`)
            .setLabel("Rövanş")
            .setEmoji("🔄")
            .setStyle(ButtonStyle.Success)
        ),
      ];
    }
    return [];
  }

  const activeFighter = game.fighters[game.turn];
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`game_duel_${game.id}_quick`)
        .setLabel("Hızlı Saldırı")
        .setEmoji("⚔️")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`game_duel_${game.id}_heavy`)
        .setLabel("Ağır Darbe")
        .setEmoji("🪓")
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(`game_duel_${game.id}_defend`)
        .setLabel("Savunma & İyileş")
        .setEmoji("🛡️")
        .setStyle(ButtonStyle.Success)
        .setDisabled(activeFighter.defendedLastTurn),
      new ButtonBuilder()
        .setCustomId(`game_duel_${game.id}_ulti`)
        .setLabel("Ulti (100⚡)")
        .setEmoji("🔥")
        .setStyle(ButtonStyle.Danger)
        .setDisabled(activeFighter.energy < 100),
      new ButtonBuilder()
        .setCustomId(`game_duel_${game.id}_forfeit`)
        .setLabel("Pes Et")
        .setEmoji("🏳️")
        .setStyle(ButtonStyle.Secondary)
    ),
  ];
}

function formatFighterField(player, fighter, isTurn) {
  const shieldBadge = fighter.shield ? " • 🛡️ **Kalkan Aktif**" : "";
  const turnArrow = isTurn ? "▶️ " : "";
  return {
    name: `${turnArrow}${player.displayName}${shieldBadge}`,
    value:
      `${formatHpBar(fighter.hp, fighter.maxHp)} **${fighter.hp}/${fighter.maxHp} HP**\n` +
      `${formatBar(fighter.energy, fighter.maxEnergy, "🟦", "⬜", 10)} ⚡ **${fighter.energy}/${fighter.maxEnergy}**`,
    inline: false,
  };
}

function renderDuelView(game) {
  if (game.status === "invite") {
    const embed = new EmbedBuilder()
      .setColor("#F97316")
      .setTitle("⚔️ Taktiksel Düello Daveti")
      .setDescription(
        `<@${game.p1.id}>, <@${game.p2.id}> kullanıcısına **Düello** meydan okuması gönderdi!\n\n` +
        `• **Süre:** <t:${Math.floor((Date.now() + INVITE_TIMEOUT_MS) / 1000)}:R> dolacak.`
      )
      .setTimestamp();
    return { embeds: [embed], components: buildDuelActionRows(game) };
  }

  let color = "#2B2D31";
  let header = `**Tur ${game.turnCount}** • Sıra: <@${game[game.turn].id}>`;

  if (game.status === "finished") {
    const winnerKey = game.winner.id === game.p1.id ? "p1" : "p2";
    const remainingHp = game.fighters[winnerKey].hp;
    if (game.finishReason === "forfeit") {
      color = "#10B981";
      header = `🏳️ <@${game.loser.id}> pes etti! Kazanan: <@${game.winner.id}> (**${remainingHp} HP** kaldı • **${game.turnCount}** tur)`;
    } else if (game.finishReason === "timeout") {
      color = "#F43F5E";
      header = `⌛ Süre doldu! Kazanan: <@${game.winner.id}> (**${remainingHp} HP** kaldı • **${game.turnCount}** tur)`;
    } else {
      color = "#10B981";
      header = `🏆 **<@${game.winner.id}> düelloyu kazandı!** (**${remainingHp} HP** kaldı • **${game.turnCount}** tur)`;
    }
  } else if (game.status === "cancelled") {
    color = "#64748B";
    header = game.cancelText || "Düello iptal edildi.";
  }

  const logBlock = game.logs.length
    ? game.logs.slice(-3).map((l) => `• ${l}`).join("\n")
    : "• Düello başladı! İlk hamleni seç.";

  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle("⚔️ Taktiksel Düello")
    .setDescription(`${header}\n\n${logBlock}`)
    .addFields(
      formatFighterField(game.p1, game.fighters.p1, game.status === "playing" && game.turn === "p1"),
      formatFighterField(game.p2, game.fighters.p2, game.status === "playing" && game.turn === "p2")
    )
    .setFooter({ text: "Kalkan: normal hasarı %60 azaltır • Ulti: kalkanı deler (100⚡)" })
    .setTimestamp();

  return { embeds: [embed], components: buildDuelActionRows(game) };
}

function scheduleDuelTurnTimeout(game) {
  setGameTimer(game, DUEL_TURN_TIMEOUT_MS, async () => {
    if (game.status !== "playing") return;
    const loserKey = game.turn;
    const winnerKey = loserKey === "p1" ? "p2" : "p1";
    game.status = "finished";
    game.winner = game[winnerKey];
    game.loser = game[loserKey];
    game.finishReason = "timeout";
    game.allowRematch = false;
    deleteGame(game);
    if (game.message) {
      await game.message.edit(renderDuelView(game)).catch(() => {});
    }
  });
}

async function createDuelGame(client, interaction, opponentUser) {
  const isBot = !opponentUser || opponentUser.id === client.user.id;
  if (!isBot && opponentUser.id === interaction.user.id) {
    return interaction.reply({ content: "🚫 | Kendinle düello yapamazsın!", ephemeral: true });
  }
  if (!isBot && opponentUser.bot) {
    return interaction.reply({
      content: "🚫 | Başka botlarla düello yapamazsın. Bot'a karşı oynamak için rakip seçme veya beni seç.",
      ephemeral: true,
    });
  }

  const limitErr = canStartGame(
    interaction.guildId,
    interaction.user.id,
    isBot ? client.user.id : opponentUser.id,
    isBot
  );
  if (limitErr) {
    return interaction.reply({ content: limitErr, ephemeral: true });
  }

  const game = {
    id: generateGameId(),
    type: "duel",
    guildId: interaction.guildId,
    channelId: interaction.channelId,
    p1: makeUserSnapshot(interaction.user),
    p2: makeUserSnapshot(isBot ? client.user : opponentUser),
    isBot,
    fighters: {
      p1: createFreshFighter(),
      p2: createFreshFighter(),
    },
    turn: "p1",
    lastStarter: "p1",
    turnCount: 1,
    logs: [],
    status: isBot ? "playing" : "invite",
    winner: null,
    loser: null,
    finishReason: null,
    allowRematch: true,
    busy: false,
    timer: null,
    message: null,
  };

  activeGames.set(game.id, game);
  const reply = await interaction.reply({ ...renderDuelView(game), fetchReply: true });
  game.message = reply;

  if (isBot) {
    scheduleDuelTurnTimeout(game);
  } else {
    setGameTimer(game, INVITE_TIMEOUT_MS, () =>
      expireMessage(game, "⌛ | Davet süresi dolduğu için düello iptal edildi.")
    );
  }
  return reply;
}

async function handleDuelButton(interaction, game, action) {
  const userId = interaction.user.id;
  const isParticipant = userId === game.p1.id || (!game.isBot && userId === game.p2.id);

  if (game.status === "invite") {
    if (action === "accept") {
      if (userId !== game.p2.id) {
        return interaction.reply({ content: "🚫 | Bu daveti yalnızca davet edilen kişi kabul edebilir.", ephemeral: true });
      }
      game.status = "playing";
      const starter = Math.random() < 0.5 ? "p1" : "p2";
      game.turn = starter;
      game.lastStarter = starter;
      scheduleDuelTurnTimeout(game);
      return interaction.update(renderDuelView(game)).catch(() => {});
    }
    if (action === "decline") {
      if (userId !== game.p2.id) {
        return interaction.reply({ content: "🚫 | Bu daveti yalnızca davet edilen kişi reddedebilir.", ephemeral: true });
      }
      game.status = "cancelled";
      game.cancelText = `❌ <@${game.p2.id}> düello davetini reddetti.`;
      game.allowRematch = false;
      deleteGame(game);
      return interaction.update(renderDuelView(game)).catch(() => {});
    }
    if (action === "cancel") {
      if (userId !== game.p1.id) {
        return interaction.reply({ content: "🚫 | Daveti yalnızca gönderen kişi iptal edebilir.", ephemeral: true });
      }
      game.status = "cancelled";
      game.cancelText = `🚫 <@${game.p1.id}> düello davetini iptal etti.`;
      game.allowRematch = false;
      deleteGame(game);
      return interaction.update(renderDuelView(game)).catch(() => {});
    }
    return interaction.deferUpdate().catch(() => {});
  }

  if (action === "rematch") {
    if (!isParticipant) {
      return interaction.reply({ content: "🚫 | Rövanşı yalnızca oyuncular başlatabilir.", ephemeral: true });
    }
    if (game.status !== "finished" || !game.allowRematch) {
      return interaction.reply({ content: "⌛ | Rövanş süresi dolmuş.", ephemeral: true });
    }
    game.fighters = { p1: createFreshFighter(), p2: createFreshFighter() };
    game.logs = [];
    game.turnCount = 1;
    game.winner = null;
    game.loser = null;
    game.finishReason = null;
    game.status = "playing";
    game.allowRematch = true;
    const nextStarter = game.isBot ? "p1" : game.lastStarter === "p1" ? "p2" : "p1";
    game.turn = nextStarter;
    game.lastStarter = nextStarter;
    scheduleDuelTurnTimeout(game);
    return interaction.update(renderDuelView(game)).catch(() => {});
  }

  if (game.status !== "playing") {
    return interaction.reply({ content: "⌛ | Bu düello sona ermiş.", ephemeral: true });
  }

  if (action === "forfeit") {
    if (!isParticipant) {
      return interaction.reply({ content: "🚫 | Bu düelloda değilsin.", ephemeral: true });
    }
    const loserKey = userId === game.p1.id ? "p1" : "p2";
    const winnerKey = loserKey === "p1" ? "p2" : "p1";
    game.status = "finished";
    game.winner = game[winnerKey];
    game.loser = game[loserKey];
    game.finishReason = "forfeit";
    scheduleRematchTimeout(game);
    return interaction.update(renderDuelView(game)).catch(() => {});
  }

  if (!isParticipant) {
    return interaction.reply({ content: "🚫 | Bu düellonun oyuncusu değilsin.", ephemeral: true });
  }
  if (game[game.turn].id !== userId) {
    return interaction.reply({ content: "⏳ | Şu an senin sıran değil!", ephemeral: true });
  }

  const attackerKey = game.turn;
  const defenderKey = attackerKey === "p1" ? "p2" : "p1";
  const result = resolveDuelAction(
    game.fighters[attackerKey],
    game.fighters[defenderKey],
    game[attackerKey].displayName,
    game[defenderKey].displayName,
    action
  );
  if (!result.ok) {
    return interaction.reply({ content: `🚫 | ${result.error}`, ephemeral: true });
  }

  game.logs.push(result.log);

  if (game.fighters[defenderKey].hp <= 0) {
    game.status = "finished";
    game.winner = game[attackerKey];
    game.loser = game[defenderKey];
    game.finishReason = "win";
    scheduleRematchTimeout(game);
    return interaction.update(renderDuelView(game)).catch(() => {});
  }

  game.turn = defenderKey;
  game.turnCount += 1;

  // Bot responds immediately in the same message update
  if (game.isBot && game.turn === "p2") {
    const botAction = chooseDuelBotAction(game.fighters.p2, game.fighters.p1);
    const botRes = resolveDuelAction(
      game.fighters.p2,
      game.fighters.p1,
      game.p2.displayName,
      game.p1.displayName,
      botAction
    );
    if (botRes.ok) {
      game.logs.push(botRes.log);
    }

    if (game.fighters.p1.hp <= 0) {
      game.status = "finished";
      game.winner = game.p2;
      game.loser = game.p1;
      game.finishReason = "win";
      scheduleRematchTimeout(game);
      return interaction.update(renderDuelView(game)).catch(() => {});
    }

    game.turn = "p1";
    game.turnCount += 1;
  }

  scheduleDuelTurnTimeout(game);
  return interaction.update(renderDuelView(game)).catch(() => {});
}

// ======================= DISCORD HANDLER =======================

function registerGameHandler(client) {
  client.on("interactionCreate", async (interaction) => {
    if (!interaction.isButton()) return;
    if (!interaction.customId.startsWith("game_")) return;

    const parts = interaction.customId.split("_");
    if (parts.length < 4) return;
    const [, type, gameId, action] = parts;
    if (type !== "xox" && type !== "duel") return;

    const game = activeGames.get(gameId);
    if (!game) {
      if (interaction.message?.components?.length) {
        interaction.message
          .edit({ components: disableRows(interaction.message.components) })
          .catch(() => {});
      }
      return interaction
        .reply({ content: "⌛ | Bu karşılaşma sona ermiş veya süresi dolmuş.", ephemeral: true })
        .catch(() => {});
    }

    if (game.busy) {
      return interaction
        .reply({ content: "⏳ | Bir önceki hamle işleniyor, lütfen bekle.", ephemeral: true })
        .catch(() => {});
    }

    game.busy = true;
    try {
      if (type === "xox") {
        await handleXoxButton(interaction, game, action);
      } else {
        await handleDuelButton(interaction, game, action);
      }
    } catch (err) {
      console.error(`[GAMES] ${type}/${action}:`, err);
      const replyPayload = { content: "⚠️ | Oyun hamlesi işlenirken bir hata oluştu.", ephemeral: true };
      if (interaction.deferred || interaction.replied) {
        await interaction.followUp(replyPayload).catch(() => {});
      } else {
        await interaction.reply(replyPayload).catch(() => {});
      }
    } finally {
      game.busy = false;
    }
  });
}

module.exports = {
  registerGameHandler,
  createXoxGame,
  createDuelGame,
  // Exported for testing
  _internal: {
    activeGames,
    evaluateXoxBoard,
    computeBotMove,
    createFreshFighter,
    resolveDuelAction,
    chooseDuelBotAction,
    deleteGame,
  },
};
