const db = require("../database/kv");

const BACKUP_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const USER_ID_RE = /^\d{17,20}$/;

function isValidBackupId(id) {
  return typeof id === "string" && BACKUP_ID_RE.test(id.trim());
}

function getBackupPrefix(userId) {
  const cleanUser = String(userId || "").trim();
  if (!USER_ID_RE.test(cleanUser)) return null;
  return `backup_${cleanUser}_`;
}

function getBackupKey(userId, backupId) {
  const prefix = getBackupPrefix(userId);
  if (!prefix || !isValidBackupId(backupId)) return null;
  return `${prefix}${backupId.trim()}`;
}

function getBackup(userId, backupId) {
  const key = getBackupKey(userId, backupId);
  if (!key) return null;
  return db.get(key) || null;
}

function saveBackup(userId, backupId, data) {
  const key = getBackupKey(userId, backupId);
  if (!key) return false;
  db.set(key, data);
  return true;
}

function deleteBackup(userId, backupId) {
  const key = getBackupKey(userId, backupId);
  if (!key || !db.get(key)) return false;
  db.delete(key);
  return true;
}

function listBackups(userId) {
  const prefix = getBackupPrefix(userId);
  if (!prefix) return [];

  return db
    .all()
    .filter((entry) => entry.id.startsWith(prefix))
    .map((entry) => ({
      backupId: entry.id.slice(prefix.length),
      data: entry.data,
    }))
    .sort((a, b) => (b.data?.createdAt || 0) - (a.data?.createdAt || 0) || b.backupId.localeCompare(a.backupId));
}

async function handleBackupAutocomplete(interaction) {
  const focused = String(interaction.options.getFocused() || "").trim().toLowerCase();
  const entries = listBackups(interaction.user.id).map(({ backupId, data }) => {
    const backupName = data?.name || backupId;
    const serverName = data?.server?.name || "Sunucu";
    const label = `${backupName} — ${serverName} (${backupId})`.slice(0, 100);
    return {
      backupId,
      label,
      search: `${backupId} ${backupName} ${serverName}`.toLowerCase(),
    };
  });

  const choices = entries
    .filter((e) => !focused || e.search.includes(focused))
    .slice(0, 25)
    .map((e) => ({ name: e.label, value: e.backupId }));

  return interaction.respond(choices).catch(() => {});
}

module.exports = {
  isValidBackupId,
  getBackupKey,
  getBackup,
  saveBackup,
  deleteBackup,
  listBackups,
  handleBackupAutocomplete,
};
