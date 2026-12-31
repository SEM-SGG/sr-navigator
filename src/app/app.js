// Globale Speicher der Anwendung: Bibliothek (eingebettete und lokal gespeicherte Erlasse), Sammelkorb, Einstellungen.
import { t, uiLang } from './lib/i18n.js';
import { createStore } from './state.js';
import { kvGet, kvSet, kvRead, kvUpdate, onForeignUpdate } from './lib/store.js';
import { Data, summarize, fetchedLater, setRefLibrary, refLibraryState } from './data.js';

export const libraryStore = createStore([]); // [{ id, summary, source: 'embedded'|'local'|'updated', order }]
export const basketStore = createStore([]);
export const toastStore = createStore([]);
export const settingsStore = createStore({ origin: true, stagebar: true, originList: false });
export const panelStore = createStore({ basket: false });
export const jobStore = createStore(null); // laufender Abruf: { kind, id, done, total, label, error, controller }
export const metaStore = createStore({});

let embedded = { index: { order: [], works: {} }, bundle: () => null, meta: {} };
const dataCache = new Map();
const localIds = new Set();

let tid = 0;
export function toast(text, kind = 'info', ms = 6000) {
  const id = ++tid;
  toastStore.set((l) => [...l, { id, text, kind }]);
  if (ms) setTimeout(() => toastStore.set((l) => l.filter((x) => x.id !== id)), ms);
  return id;
}

function rebuildList() {
  const out = [];
  const seen = new Set();
  embedded.index.order.forEach((id, i) => {
    const local = localIds.has(id);
    const sum = local ? (localSummaries.get(id) || embedded.index.works[id]) : embedded.index.works[id];
    out.push({ id, summary: sum, source: local ? 'updated' : 'embedded', embedded: true, order: i });
    seen.add(id);
  });
  for (const id of localOrder) if (!seen.has(id) && localSummaries.has(id)) out.push({ id, summary: localSummaries.get(id), source: 'local', embedded: false, order: out.length });
  libraryStore.set(out);
}
const localSummaries = new Map();
const localRevs = new Map(); // je lokalem Erlass die Kennung der letzten Speicherung
let localOrder = [];

export function initLibrary(emb) {
  embedded = emb;
  metaStore.set(emb.meta || {});
  rebuildList();
}

/** Gilt für diesen Erlass die eingebettete Fassung? Ja, ausser das lokale Bundle wurde später abgerufen. Nur für eingebettete Erlasse. */
const embeddedWins = (id, fetched) => isEmbedded(id) && !fetchedLater(fetched, embedded.index.works[id].fetched);
/** Meldung zu Erlassen, deren eingebettete Fassung gilt; bleibt bis zum Schliessen stehen. */
function toastEmbeddedWins(key, ids) {
  const name = (s) => (s.abbr && (s.abbr[uiLang()] || s.abbr.de)) || s.sr || s.id;
  toast(t(key, { names: ids.map((id) => name(embedded.index.works[id])).join(', ') }), 'info', 0);
}

export async function loadPersisted() {
  onForeignUpdate((key) => (key === 'basket' ? syncBasket() : kvRead('works').then(applyIndex).catch(() => {})));
  const stored = (await kvGet('basket', [])) || [];
  const cards = checkedCards(stored);
  basketStore.set(cards);
  if (cards.length !== stored.length || cards.some((c, i) => c !== stored[i])) await changeBasket((l) => l); // Defekte Einträge auch im Speicher bereinigen
  settingsStore.set({ ...settingsStore.get(), ...((await kvGet('settings', {})) || {}) });
  const works = (await kvGet('works', [])) || [];
  applyIndex(works);
  const stale = works.filter((x) => embeddedWins(x.id, x.summary && x.summary.fetched)).map((x) => x.id);
  if (stale.length) {
    Promise.all(stale.map(removeWork)).catch(() => {});
    toastEmbeddedWins('lib.stale.removed', stale);
  }
}
export function persistSettings() { kvSet('settings', settingsStore.get()).catch(() => {}); }

/** Gespeicherte Liste der lokalen Erlasse [{ id, summary, rev }] übernehmen; anderswo geänderte oder entfernte Erlasse neu öffnen. */
function applyIndex(list) {
  const before = new Map(localRevs);
  localOrder = []; localIds.clear(); localSummaries.clear(); localRevs.clear();
  for (const x of (list || []).filter((e) => !embeddedWins(e.id, e.summary && e.summary.fetched))) { localOrder.push(x.id); localIds.add(x.id); localSummaries.set(x.id, x.summary); localRevs.set(x.id, x.rev || ''); }
  for (const id of new Set([...before.keys(), ...localOrder])) if (before.get(id) !== localRevs.get(id)) dataCache.delete(id);
  rebuildList();
}

/** Data-Objekt eines Erlasses (Bundle aus IndexedDB oder Einbettung, beim ersten Zugriff entpackt). */
export async function openWork(id) {
  if (dataCache.has(id)) return dataCache.get(id);
  let bundle = null, source = 'embedded';
  if (localIds.has(id)) { bundle = await kvGet('work:' + id, null); source = embedded.index.works[id] ? 'updated' : 'local'; }
  if (!bundle && embedded.index.works[id]) { bundle = embedded.bundle(id); source = 'embedded'; }
  if (!bundle) return null;
  const d = new Data(bundle, { source });
  dataCache.set(id, d);
  return d;
}
export const cachedWork = (id) => dataCache.get(id) || null;

/** Alle Erlasse der Bibliothek öffnen und für die Auflösung der Verweisziele melden (SPEC §12.3). */
export async function openRefLibrary() {
  const order = libraryStore.get().map((e) => e.id);
  const datas = new Map();
  for (const id of order) { const d = await openWork(id); if (d) datas.set(id, d); }
  const st = refLibraryState();
  const same = st.order.join('|') === order.filter((id) => datas.has(id)).join('|') && [...datas].every(([id, d]) => st.datas.get(id) === d);
  if (!same) setRefLibrary(datas, order);
  return refLibraryState();
}
export const hasWork = (id) => !!embedded.index.works[id] || localIds.has(id);
export const isEmbedded = (id) => !!embedded.index.works[id];

/** Bundle lokal speichern (neu hinzugefügt oder aktualisiert). */
export async function saveWork(bundle) {
  const id = bundle.work.id;
  const entry = { id, summary: summarize(bundle), rev: newId() };
  const put = (list = []) => (list.some((x) => x.id === id) ? list.map((x) => (x.id === id ? entry : x)) : [...list, entry]);
  applyIndex(await kvUpdate('works', put, (store) => store.put(bundle, 'work:' + id)));
}

/** Lokal gespeicherten Erlass entfernen; eingebettete fallen auf die eingebettete Fassung zurück. */
export async function removeWork(id) {
  applyIndex(await kvUpdate('works', (list = []) => list.filter((x) => x.id !== id), (store) => store.delete('work:' + id)));
}

/** Bundle für Projektdatei und Aktualisierung (das tatsächlich verwendete). */
export async function workBundle(id) {
  if (localIds.has(id)) return kvGet('work:' + id, null);
  return embedded.bundle(id);
}

// ------------------------------------------------------------ Sammelkorb
const newId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** Was Anzeige und Export einer Karte zwingend brauchen: Erlass, Bestimmung, Art; die Sprache darf fehlen. */
const isCard = (c) => !!c && ['w', 'unit', 'kind'].every((k) => c[k] && typeof c[k] === 'string') && (c.ui == null || typeof c.ui === 'string');
/** Gültige Karten einer Liste, jede mit eigener id und nur einmal. */
function checkedCards(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).filter(isCard).map((c) => (c.id ? c : { ...c, id: newId() })).filter((c) => !seen.has(c.id) && seen.add(c.id));
}

let basketQueue = Promise.resolve(); // Änderungen nacheinander
let unsaved = []; // Änderungen, die sich nicht speichern liessen; die nächste holt sie nach
/** Sammelkorb ändern: fn(Karten) → Karten gilt dem gespeicherten Stand, nicht der Anzeige. So bleiben Karten anderer Tabs erhalten. */
function changeBasket(fn) {
  basketQueue = basketQueue.then(async () => {
    try {
      basketStore.set(await kvUpdate('basket', (l) => [...unsaved, fn].reduce((x, f) => f(x), checkedCards(l))));
      unsaved = [];
    } catch {
      unsaved.push(fn);
      basketStore.set(fn(basketStore.get()));
      toast(t('basket.saveFailed'), 'error');
    }
  });
  return basketQueue;
}
/** Stand übernehmen, den ein anderer Tab gespeichert hat. */
function syncBasket() {
  basketQueue = basketQueue.then(async () => basketStore.set(unsaved.reduce((x, f) => f(x), checkedCards(await kvRead('basket'))))).catch(() => {});
}
export const removeCards = (ids) => changeBasket((l) => l.filter((c) => !ids.includes(c.id)));
/** Karte um d Plätze verschieben */
export const moveCard = (id, d) => changeBasket((l) => {
  const i = l.findIndex((c) => c.id === id), j = i + d;
  if (i < 0 || j < 0 || j >= l.length) return l;
  const out = [...l];
  out.splice(j, 0, ...out.splice(i, 1));
  return out;
});
export async function addToBasket(item) {
  const card = { ...item, id: newId() };
  await changeBasket((l) => [...l, card]);
  toast(t('basket.added', { n: basketStore.get().length }), 'success', 3500);
}

// ------------------------------------------------------------ Projektdatei
export const PROJECT_KIND = 'sr-navigator-project';
export async function projectData() {
  const works = [];
  for (const id of localOrder) { const b = await kvGet('work:' + id, null); if (b) works.push(b); }
  return { kind: PROJECT_KIND, version: 1, created: new Date().toISOString(), works, basket: basketStore.get(), settings: settingsStore.get() };
}
/** Projektdatei laden. Karten kommen zum Sammelkorb hinzu. Liefert { works, cards, skipped }: Erlasse, neue Karten, ungültige Einträge. */
export async function importProject(obj) {
  if (!obj || obj.kind !== PROJECT_KIND || !Array.isArray(obj.works)) throw new Error(t('lib.project.invalid'));
  let n = 0;
  const stale = [];
  for (const b of obj.works) {
    if (!b || b.schema !== 2 || !b.work || !b.work.id || !b.units) continue;
    if (embeddedWins(b.work.id, b.fetched)) { stale.push(b.work.id); continue; }
    await saveWork(b);
    n++;
  }
  if (stale.length) toastEmbeddedWins('lib.stale.skipped', stale);
  const given = obj.basket == null ? [] : [].concat(obj.basket);
  const cards = checkedCards(given);
  let added = 0;
  if (cards.length) await changeBasket((l) => { const next = checkedCards([...l, ...cards]); added = next.length - l.length; return next; });
  if (obj.settings && typeof obj.settings === 'object') { settingsStore.set({ ...settingsStore.get(), ...obj.settings }); persistSettings(); }
  return { works: n, cards: added, skipped: given.filter((c) => !isCard(c)).length };
}
