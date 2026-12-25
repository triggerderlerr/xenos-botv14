const { createCanvas, loadImage } = require("canvas");
const { AttachmentBuilder, EmbedBuilder } = require("discord.js");
const axios = require("axios");
const moment = require("moment");
const db = require("../database/kv");

const CARD_WIDTH = 960;
const CARD_HEIGHT = 360;
const FONT_STACK = '"DejaVu Sans", "Liberation Sans", "Noto Sans", "Arial", sans-serif';
const IMAGE_TIMEOUT_MS = 5000;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const TRUSTED_ACCOUNT_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const THEMES = {
  join: {
    accent: "#10B981",
    accentSoft: "rgba(16, 185, 129, 0.18)",
    accentBorder: "rgba(16, 185, 129, 0.45)",
    accentGlow: "rgba(16, 185, 129, 0.35)",
    bgStops: ["#0B1020", "#111A2E", "#0C2420"],
    badgeText: "SUNUCUYA KATILDI",
    embedColor: "#10B981",
    fileName: "hosgeldin.png",
  },
  leave: {
    accent: "#F43F5E",
    accentSoft: "rgba(244, 63, 94, 0.18)",
    accentBorder: "rgba(244, 63, 94, 0.45)",
    accentGlow: "rgba(244, 63, 94, 0.35)",
    bgStops: ["#0B1020", "#1A1228", "#26111A"],
    badgeText: "SUNUCUDAN AYRILDI",
    embedColor: "#F43F5E",
    fileName: "gulegule.png",
  },
};

function isValidHttpsUrl(url) {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 500) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

async function fetchImageBuffer(url) {
  if (!isValidHttpsUrl(url)) return null;
  const res = await axios.get(url.trim(), {
    responseType: "arraybuffer",
    timeout: IMAGE_TIMEOUT_MS,
    maxContentLength: MAX_IMAGE_BYTES,
    maxBodyLength: MAX_IMAGE_BYTES,
    headers: { "User-Agent": "XenosBot/1.0" },
  });
  return Buffer.from(res.data);
}

function traceRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCoverImage(ctx, img, targetX, targetY, targetW, targetH) {
  const imgRatio = img.width / img.height;
  const targetRatio = targetW / targetH;
  let drawW = targetW;
  let drawH = targetH;
  let offsetX = targetX;
  let offsetY = targetY;

  if (imgRatio > targetRatio) {
    drawW = targetH * imgRatio;
    offsetX = targetX - (drawW - targetW) / 2;
  } else {
    drawH = targetW / imgRatio;
    offsetY = targetY - (drawH - targetH) / 2;
  }
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
}

function fitText(ctx, text, maxWidth, maxFontSize, minFontSize, weight = "bold") {
  const raw = String(text ?? "").replace(/[\r\n\t]+/g, " ").trim() || "—";
  let size = maxFontSize;
  while (size > minFontSize) {
    ctx.font = `${weight} ${size}px ${FONT_STACK}`;
    if (ctx.measureText(raw).width <= maxWidth) {
      return { text: raw, font: ctx.font, size };
    }
    size -= 1;
  }

  ctx.font = `${weight} ${minFontSize}px ${FONT_STACK}`;
  if (ctx.measureText(raw).width <= maxWidth) {
    return { text: raw, font: ctx.font, size: minFontSize };
  }

  const ellipsis = "...";
  let truncated = raw;
  while (truncated.length > 1 && ctx.measureText(truncated + ellipsis).width > maxWidth) {
    truncated = truncated.slice(0, -1).trimEnd();
  }
  return { text: truncated + ellipsis, font: ctx.font, size: minFontSize };
}

function drawBackground(ctx, theme, bgImage) {
  if (bgImage) {
    drawCoverImage(ctx, bgImage, 0, 0, CARD_WIDTH, CARD_HEIGHT);
    ctx.fillStyle = "rgba(9, 13, 22, 0.65)";
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  } else {
    const grad = ctx.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
    grad.addColorStop(0, theme.bgStops[0]);
    grad.addColorStop(0.55, theme.bgStops[1]);
    grad.addColorStop(1, theme.bgStops[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

    // Subtle procedural grid lines for visual depth
    ctx.save();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.045)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= CARD_WIDTH; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, CARD_HEIGHT);
      ctx.stroke();
    }
    for (let y = 0; y <= CARD_HEIGHT; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(CARD_WIDTH, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Soft radial accent glow behind avatar
  const glowLeft = ctx.createRadialGradient(165, 180, 12, 165, 180, 220);
  glowLeft.addColorStop(0, theme.accentGlow);
  glowLeft.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glowLeft;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Secondary subtle corner glow on bottom-right
  const glowRight = ctx.createRadialGradient(890, 320, 10, 890, 320, 260);
  glowRight.addColorStop(0, theme.accentSoft);
  glowRight.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glowRight;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Rounded glassmorphic inner frame
  ctx.save();
  traceRoundedRect(ctx, 28, 28, CARD_WIDTH - 56, CARD_HEIGHT - 56, 24);
  ctx.fillStyle = bgImage ? "rgba(11, 16, 32, 0.52)" : "rgba(15, 23, 42, 0.62)";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.11)";
  ctx.stroke();
  ctx.restore();

  // Accent bar on left inner edge
  ctx.save();
  traceRoundedRect(ctx, 28, 76, 5, CARD_HEIGHT - 152, 3);
  ctx.fillStyle = theme.accent;
  ctx.fill();
  ctx.restore();
}

function drawAvatar(ctx, cx, cy, r, theme, avatarImg, displayName) {
  // Outer glow ring
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 9, 0, Math.PI * 2);
  ctx.strokeStyle = theme.accentBorder;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
  ctx.fillStyle = "#0F172A";
  ctx.fill();
  ctx.restore();

  // Clipped avatar or monogram fallback
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  if (avatarImg) {
    ctx.drawImage(avatarImg, cx - r, cy - r, r * 2, r * 2);
  } else {
    const monoGrad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    monoGrad.addColorStop(0, "#1E293B");
    monoGrad.addColorStop(1, "#0F172A");
    ctx.fillStyle = monoGrad;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    const initial = (String(displayName || "?").trim().charAt(0) || "?").toLocaleUpperCase("tr-TR");
    ctx.fillStyle = theme.accent;
    ctx.font = `bold 72px ${FONT_STACK}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initial, cx, cy + 4);
  }
  ctx.restore();

  // Crisp inner ring border
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.restore();
}

function drawBadge(ctx, x, y, text, dotColor, bgColor, borderColor, textColor) {
  ctx.save();
  ctx.font = `bold 13px ${FONT_STACK}`;
  const metrics = ctx.measureText(text);
  const padX = 14;
  const dotSpace = 14;
  const h = 30;
  const w = metrics.width + padX * 2 + dotSpace;

  traceRoundedRect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = bgColor;
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Vector dot icon (emoji-free)
  ctx.beginPath();
  ctx.arc(x + padX + 3, y + h / 2, 4, 0, Math.PI * 2);
  ctx.fillStyle = dotColor;
  ctx.fill();

  ctx.fillStyle = textColor;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(text, x + padX + dotSpace, y + h / 2 + 0.5);
  ctx.restore();
  return w;
}

function drawMetaPill(ctx, x, y, text, options = {}) {
  const {
    bg = "rgba(30, 41, 59, 0.78)",
    border = "rgba(148, 163, 184, 0.25)",
    color = "#E2E8F0",
    dotColor = null,
    maxWidth = 240,
  } = options;

  ctx.save();
  const h = 36;
  const padX = 14;
  const dotSpace = dotColor ? 13 : 0;
  const fitted = fitText(ctx, text, maxWidth - padX * 2 - dotSpace, 14, 11, "600");
  ctx.font = fitted.font;
  const w = Math.min(maxWidth, Math.ceil(ctx.measureText(fitted.text).width) + padX * 2 + dotSpace);

  traceRoundedRect(ctx, x, y, w, h, 11);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  if (dotColor) {
    ctx.beginPath();
    ctx.arc(x + padX + 3, y + h / 2, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = dotColor;
    ctx.fill();
  }

  ctx.fillStyle = color;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(fitted.text, x + padX + dotSpace, y + h / 2 + 0.5);
  ctx.restore();
  return w;
}

async function renderWelcomeCard(member, type = "join", options = {}) {
  const theme = type === "leave" ? THEMES.leave : THEMES.join;
  const user = member?.user || {};
  const guild = member?.guild || {};
  const displayName = user.globalName || user.username || "Kullanıcı";
  const handle = `@${user.username || member?.id || "uye"}`;
  const guildName = guild.name || "Sunucu";
  const memberCount = guild.memberCount ?? 0;

  let avatarUrl = null;
  if (typeof user.displayAvatarURL === "function") {
    avatarUrl = user.displayAvatarURL({ extension: "png", forceStatic: true, size: 256 });
  } else if (typeof options.avatarUrl === "string") {
    avatarUrl = options.avatarUrl;
  }

  const [bgImg, avatarImg] = await Promise.all([
    options.bgUrl
      ? fetchImageBuffer(options.bgUrl)
          .then((buf) => (buf ? loadImage(buf) : null))
          .catch(() => null)
      : Promise.resolve(null),
    avatarUrl
      ? fetchImageBuffer(avatarUrl)
          .then((buf) => (buf ? loadImage(buf) : null))
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  const canvas = createCanvas(CARD_WIDTH, CARD_HEIGHT);
  const ctx = canvas.getContext("2d");

  drawBackground(ctx, theme, bgImg);
  drawAvatar(ctx, 165, 180, 86, theme, avatarImg, displayName);

  const contentX = 290;
  const contentRight = 892;
  const contentWidth = contentRight - contentX;

  // Top row: status badge (left) and truncated server name (right)
  const badgeW = drawBadge(
    ctx,
    contentX,
    72,
    theme.badgeText,
    theme.accent,
    theme.accentSoft,
    theme.accentBorder,
    "#F8FAFC"
  );

  const serverMaxW = Math.max(80, contentWidth - badgeW - 20);
  const serverFit = fitText(ctx, guildName, serverMaxW, 15, 12, "600");
  ctx.save();
  ctx.font = serverFit.font;
  ctx.fillStyle = "rgba(203, 213, 225, 0.78)";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(serverFit.text, contentRight, 87);
  ctx.restore();

  // Main title (display name)
  const titleFit = fitText(ctx, displayName, contentWidth, 42, 24, "bold");
  ctx.save();
  ctx.font = titleFit.font;
  ctx.fillStyle = "#F8FAFC";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(titleFit.text, contentX, 124);
  ctx.restore();

  // Subtitle (@username)
  const handleFit = fitText(ctx, handle, contentWidth, 21, 14, "normal");
  ctx.save();
  ctx.font = handleFit.font;
  ctx.fillStyle = "#94A3B8";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(handleFit.text, contentX, 178);
  ctx.restore();

  // Horizontal gradient separator line
  ctx.save();
  const sepGrad = ctx.createLinearGradient(contentX, 220, contentRight, 220);
  sepGrad.addColorStop(0, theme.accentBorder);
  sepGrad.addColorStop(0.55, "rgba(148, 163, 184, 0.28)");
  sepGrad.addColorStop(1, "rgba(148, 163, 184, 0.0)");
  ctx.strokeStyle = sepGrad;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(contentX, 220);
  ctx.lineTo(contentRight, 220);
  ctx.stroke();
  ctx.restore();

  // Bottom metadata pills
  const pills = [];
  pills.push({
    text: type === "leave" ? `Kalan Üye: ${memberCount}` : `Üye #${memberCount}`,
    dotColor: theme.accent,
  });

  if (user.createdAt) {
    pills.push({
      text: `Hesap: ${moment.utc(user.createdAt).format("DD.MM.YYYY")}`,
    });
  }

  if (type === "join" && user.createdTimestamp) {
    const isTrusted = Date.now() - user.createdTimestamp >= TRUSTED_ACCOUNT_AGE_MS;
    pills.push(
      isTrusted
        ? {
            text: "Güvenilir Hesap",
            bg: "rgba(16, 185, 129, 0.14)",
            border: "rgba(16, 185, 129, 0.42)",
            color: "#A7F3D0",
            dotColor: "#10B981",
          }
        : {
            text: "Yeni Hesap",
            bg: "rgba(245, 158, 11, 0.16)",
            border: "rgba(245, 158, 11, 0.48)",
            color: "#FDE68A",
            dotColor: "#F59E0B",
          }
    );
  } else if (type === "leave" && member?.joinedAt) {
    pills.push({
      text: `Katılım: ${moment.utc(member.joinedAt).format("DD.MM.YYYY")}`,
    });
  }

  let pillX = contentX;
  const pillY = 246;
  const pillGap = 12;
  const maxTotalW = contentWidth;

  for (const pill of pills) {
    const remaining = maxTotalW - (pillX - contentX);
    if (remaining < 95) break;
    const drawnW = drawMetaPill(ctx, pillX, pillY, pill.text, {
      ...pill,
      maxWidth: Math.min(225, remaining),
    });
    pillX += drawnW + pillGap;
  }

  return canvas.toBuffer("image/png");
}

async function buildJoinLeavePayload(member, type = "join", opts = {}) {
  const isLeave = type === "leave";
  const theme = isLeave ? THEMES.leave : THEMES.join;
  const guildId = member.guild.id;
  const useVisual = opts.forceVisual ?? db.get(`gelenGidenGorsel_${guildId}`) !== false;
  const bgUrl = opts.bgUrl !== undefined ? opts.bgUrl : db.get(`gelenGidenBg_${guildId}`);

  const description = isLeave
    ? `📤 **${member.user?.username || member.id}** sunucudan ayrıldı. (**${member.guild.memberCount}** üye)`
    : `📥 <@${member.id}> sunucuya katıldı. (**${member.guild.memberCount}** üye)`;

  const embed = new EmbedBuilder()
    .setColor(theme.embedColor)
    .setDescription(description)
    .setTimestamp();

  if (!useVisual) {
    return { embeds: [embed] };
  }

  try {
    const buffer = await renderWelcomeCard(member, isLeave ? "leave" : "join", { bgUrl });
    const attachment = new AttachmentBuilder(buffer, { name: theme.fileName });
    embed.setImage(`attachment://${theme.fileName}`);
    return { embeds: [embed], files: [attachment] };
  } catch (err) {
    console.warn(`[WELCOME CARD] Kart oluşturulamadı (${guildId}):`, err.message);
    return { embeds: [embed] };
  }
}

async function sendJoinLeaveCard(channel, member, type = "join") {
  if (!channel) return;
  const payload = await buildJoinLeavePayload(member, type);
  return channel.send(payload).catch(() => {});
}

module.exports = {
  CARD_WIDTH,
  CARD_HEIGHT,
  isValidHttpsUrl,
  renderWelcomeCard,
  buildJoinLeavePayload,
  sendJoinLeaveCard,
};
