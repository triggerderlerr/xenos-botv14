const mongoose = require("mongoose");

const kvSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    value: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { versionKey: false, collection: "kv_store" }
);

const KV = mongoose.models.KV || mongoose.model("KV", kvSchema);
const cache = new Map();
let initialized = false;

async function init() {
  if (mongoose.connection.readyState !== 1) {
    console.warn("[DB] MongoDB bağlı değil; veriler sadece bellekte tutulacak.");
    return;
  }
  const docs = await KV.find({}, { key: 1, value: 1, _id: 0 }).lean();
  cache.clear();
  for (const doc of docs) {
    cache.set(doc.key, doc.value);
  }
  initialized = true;
  console.log(`[✅] MongoDB KV cache yüklendi (${cache.size} kayıt)`);
}

function persistSet(key, value) {
  if (mongoose.connection.readyState !== 1) return;
  KV.findOneAndUpdate(
    { key },
    { $set: { value } },
    { upsert: true }
  ).catch((err) => console.error(`[DB SET ERROR] ${key}:`, err.message));
}

function persistDelete(key) {
  if (mongoose.connection.readyState !== 1) return;
  KV.deleteOne({ key }).catch((err) =>
    console.error(`[DB DELETE ERROR] ${key}:`, err.message)
  );
}

const db = {
  init,
  isReady: () => initialized,
  get(key) {
    return cache.get(String(key));
  },
  fetch(key) {
    return cache.get(String(key));
  },
  set(key, value) {
    const k = String(key);
    cache.set(k, value);
    persistSet(k, value);
    return value;
  },
  delete(key) {
    const k = String(key);
    const existed = cache.delete(k);
    persistDelete(k);
    return existed;
  },
  all() {
    return [...cache.entries()].map(([id, data]) => ({ id, data }));
  },
};

module.exports = db;
