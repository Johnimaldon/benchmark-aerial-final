// Browser-only project storage, used when cloud sync isn't set up.
//
// Projects used to be saved in localStorage, which browsers cap at about 5 MB:
// a single flight of drone photos fills that, after which every save failed.
// IndexedDB has no fixed cap (browsers allow a large share of free disk space),
// so it holds real flights. Projects saved the old way are moved over on first
// load and the old copy is cleared once the move has been saved.

const DB_NAME = "wisconsin-aerial";
const STORE = "kv";
const SITES_KEY = "sites";
const LEGACY_KEY = "wisconsin-aerial:sites";

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("This browser has no IndexedDB.")); return; }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Couldn't open browser storage."));
  });
  dbPromise.catch(() => { dbPromise = null; });
  return dbPromise;
}

async function idbGet(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, "readonly").objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Couldn't save to browser storage."));
    tx.onabort = () => reject(tx.error || new Error("Browser storage is full."));
  });
}

function readLegacy() {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

// Asks the browser not to clear this site's storage when the disk gets low.
// Browsers may say no; projects are still saved either way.
export async function requestPersistentStorage() {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return navigator.storage?.persist ? await navigator.storage.persist() : false;
  } catch {
    return false;
  }
}

// How much this site has stored and roughly how much the browser will allow.
export async function storageEstimate() {
  try {
    const e = await navigator.storage?.estimate?.();
    return e ? { usage: e.usage || 0, quota: e.quota || 0 } : null;
  } catch {
    return null;
  }
}

// Returns the saved projects (plain objects), or null when none are saved.
export async function loadLocalSites() {
  let sites = null;
  try {
    sites = await idbGet(SITES_KEY);
  } catch {
    return readLegacy();
  }
  if (Array.isArray(sites)) return sites;
  const legacy = readLegacy();
  if (legacy) {
    try {
      await idbSet(SITES_KEY, legacy);
      localStorage.removeItem(LEGACY_KEY);
    } catch {}
  }
  return legacy;
}

// Saves the full project list. Throws if the browser refuses (for example, the
// disk is full), so the app can say the change wasn't kept.
export async function saveLocalSites(sites) {
  await idbSet(SITES_KEY, sites);
}
