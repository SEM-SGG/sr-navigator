// Persistenz in IndexedDB (hinzugefügte und aktualisierte Erlasse, Sammelkorb, Einstellungen).
const DB = 'sr-navigator';
const STORE = 'kv';
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('IndexedDB nicht verfügbar')); return; }
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB nicht verfügbar'));
  });
  return dbp;
}
// Mehrere Tabs teilen sich den Speicher: kvUpdate meldet jede Änderung den anderen. Ohne BroadcastChannel bleibt das aus;
// kvUpdate geht trotzdem immer vom gespeicherten Stand aus, es geht also nichts verloren.
let channel = null;
try { channel = new BroadcastChannel(DB); } catch { /* nicht verfügbar */ }
/** fn(key) aufrufen, sobald ein anderer Tab mit kvUpdate geschrieben hat. */
export function onForeignUpdate(fn) { if (channel) channel.onmessage = (e) => fn(e.data); }

/** Wert lesen; scheitert, wenn der Speicher nicht lesbar ist (sonst kvGet). */
export async function kvRead(key) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const r = db.transaction(STORE).objectStore(STORE).get(key);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
export async function kvGet(key, fallback = null) {
  try {
    const v = await kvRead(key);
    return v === undefined ? fallback : v;
  } catch { return fallback; }
}
export async function kvSet(key, value) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
/**
 * Wert in einer einzigen Transaktion lesen, mit fn(alt) → neu ändern und schreiben; liefert den neuen Wert.
 * also(store) schreibt weitere Schlüssel in derselben Transaktion.
 */
export async function kvUpdate(key, fn, also = null) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    let value, failed = null;
    const r = store.get(key);
    r.onsuccess = () => {
      try { value = fn(r.result); store.put(value, key); if (also) also(store); } catch (e) { failed = e; tx.abort(); }
    };
    tx.oncomplete = () => { if (channel) channel.postMessage(key); resolve(value); };
    tx.onabort = () => reject(failed || tx.error);
  });
}
