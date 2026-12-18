// Persistance locale : annonces en IndexedDB (durable, hors-ligne),
// configuration en localStorage. Aucune donnée ne quitte le téléphone.
import { DEFAULT_CONFIG, CONFIG_VERSION } from './defaults.js';

const DB_NAME = 'veille-montres';
const STORE = 'listings';
const CONFIG_KEY = 'veille-montres.config';

let dbPromise;
function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const s = req.result.createObjectStore(STORE, { keyPath: 'id' });
      s.createIndex('status', 'status');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function tx(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const s = t.objectStore(STORE);
    const out = fn(s);
    t.oncomplete = () => resolve(out instanceof IDBRequest ? out.result : out);
    t.onerror = () => reject(t.error);
  });
}

export const listings = {
  all: () => tx('readonly', (s) => s.getAll()),
  get: (id) => tx('readonly', (s) => s.get(id)),
  put: (l) => tx('readwrite', (s) => { s.put({ ...l, updatedAt: new Date().toISOString() }); }),
  putMany: (arr) => tx('readwrite', (s) => { arr.forEach((l) => s.put(l)); }),
  remove: (id) => tx('readwrite', (s) => { s.delete(id); }),
  clear: () => tx('readwrite', (s) => { s.clear(); }),
};

/* ---------- Configuration ---------- */

/** Fusion profonde : les nouvelles clés par défaut apparaissent après une mise à jour. */
function deepMerge(base, over) {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return over ?? base;
  const out = { ...base };
  for (const [k, v] of Object.entries(over || {})) {
    const isDict = base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]);
    // Les dictionnaires « mot-clé → points » sont remplacés en bloc (suppressions possibles)
    const replaceWhole = ['brands', 'techKeywords', 'restoreKeywords', 'negativeKeywords', 'counterfeitFloors', 'quotes'].includes(k);
    out[k] = isDict && !replaceWhole ? deepMerge(base[k], v) : v;
  }
  return out;
}

export function loadConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(CONFIG_KEY) || 'null');
    return deepMerge(structuredClone(DEFAULT_CONFIG), saved || {});
  } catch {
    return structuredClone(DEFAULT_CONFIG);
  }
}

export function saveConfig(cfg) {
  localStorage.setItem(CONFIG_KEY, JSON.stringify({ ...cfg, version: CONFIG_VERSION }));
}

export function resetConfig() {
  localStorage.removeItem(CONFIG_KEY);
  return structuredClone(DEFAULT_CONFIG);
}

export function importConfig(text) {
  const parsed = JSON.parse(text);
  const cfg = deepMerge(structuredClone(DEFAULT_CONFIG), parsed.config || parsed);
  saveConfig(cfg);
  return cfg;
}

/** Demande au navigateur de ne pas purger les données (iOS/Android). */
export async function requestPersistence() {
  try { return await navigator.storage?.persist?.(); } catch { return false; }
}
