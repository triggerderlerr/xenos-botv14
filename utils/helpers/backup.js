const fs = require("fs").promises;
const path = require("path");

const BACKUPS_ROOT = path.resolve(__dirname, "../../commands/xenos-backup/backups");
const BACKUP_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

function isValidBackupId(id) {
  return typeof id === "string" && BACKUP_ID_RE.test(id.trim());
}

function getUserBackupsDir(userId) {
  const cleanUser = String(userId || "").trim();
  if (!/^\d{17,20}$/.test(cleanUser)) return null;
  return path.join(BACKUPS_ROOT, cleanUser);
}

function getSafeBackupPath(userId, backupId) {
  const dir = getUserBackupsDir(userId);
  if (!dir || !isValidBackupId(backupId)) return null;
  const resolved = path.resolve(dir, `${backupId.trim()}.json`);
  if (!resolved.startsWith(dir + path.sep)) return null;
  return resolved;
}

async function handleBackupAutocomplete(interaction) {
  const dir = getUserBackupsDir(interaction.user.id);
  if (!dir) return interaction.respond([]).catch(() => {});

  let files = [];
  try {
    files = (await fs.readdir(dir)).filter((f) => f.endsWith(".json"));
  } catch {
    return interaction.respond([]).catch(() => {});
  }

  const focused = String(interaction.options.getFocused() || "").trim().toLowerCase();
  const entries = await Promise.all(
    files.map(async (file) => {
      const backupId = file.slice(0, -5);
      if (!isValidBackupId(backupId)) return null;
      try {
        const raw = await fs.readFile(path.join(dir, file), "utf8");
        const data = JSON.parse(raw);
        const backupName = data?.name || backupId;
        const serverName = data?.server?.name || "Sunucu";
        const createdAt = Number.isFinite(data?.createdAt) ? data.createdAt : 0;
        const label = `${backupName} — ${serverName} (${backupId})`.slice(0, 100);
        return { backupId, label, createdAt, search: `${backupId} ${backupName} ${serverName}`.toLowerCase() };
      } catch {
        return { backupId, label: `⚠️ Bozuk yedek (${backupId})`.slice(0, 100), createdAt: 0, search: backupId.toLowerCase() };
      }
    })
  );

  const choices = entries
    .filter((e) => e && (!focused || e.search.includes(focused)))
    .sort((a, b) => b.createdAt - a.createdAt || b.backupId.localeCompare(a.backupId))
    .slice(0, 25)
    .map((e) => ({ name: e.label, value: e.backupId }));

  return interaction.respond(choices).catch(() => {});
}

module.exports = {
  BACKUPS_ROOT,
  isValidBackupId,
  getUserBackupsDir,
  getSafeBackupPath,
  handleBackupAutocomplete,
};
