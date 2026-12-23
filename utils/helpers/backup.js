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

module.exports = { BACKUPS_ROOT, isValidBackupId, getUserBackupsDir, getSafeBackupPath };
