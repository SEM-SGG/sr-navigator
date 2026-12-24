// Lädt die Testdaten von Fedlex nach test/fixtures/fedlex/ (gleicher Aufbau wie raw/).
// Aufruf: npm run fixtures   (braucht Zugriff auf fedlex.data.admin.ch)
//
// Nötig nur, wenn sich eine Abfrage in src/core/fedlex.js ändert (die Tests melden dann eine fehlende Antwort) oder ein
// Test eine weitere Datei braucht. Nach einer neuen Fassung der EESV nicht nötig: Die Testdaten sind eingefroren.
//
// Inhalt:
//   cc-2021-734/<JJJJMMTT>_<lang>.xml   alle Fassungen der EESV (kleinster eingebetteter Erlass)
//   cc-2021-734/fedlex/<hash>.json      Antworten auf die Abfragen für Laden, Aktualisieren und die Suche «142.206»
//   cc-1999-358/20210101_it.xml         AsylG: Kapitelköpfe, die Fedlex als Anhang ausgezeichnet hat
// Verwendet in test/core/ (über rohdaten.mjs) und in den Browsertests (mockFedlex in test/app/helpers.mjs).
// Der Wortlaut kommt unverändert von Fedlex, nie von Hand ändern.
import { mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOMParser } from 'linkedom';
import { checkUpdates, loadWork, normalizeVersions, Q, searchWorks, sparql, workIri } from '../../src/core/fedlex.js';
import { recordingFetch } from '../../scripts/lib/rawfetch.mjs';

const OUT = fileURLToPath(new URL('./fedlex', import.meta.url));
const TMP = OUT + '.tmp';
const EESV = 'cc-2021-734';
const EXTRA = [{ id: 'cc-1999-358', date: '2021-01-01', lang: 'it' }];
const fileName = (date, lang) => `${date.replace(/-/g, '')}_${lang}.xml`;

// Schreibt Antworten auf Abfragen (recordingFetch) und jeden Volltext, den der Kern lädt.
function recorder(id) {
  const inner = recordingFetch(id, { root: TMP });
  return async (url, init) => {
    const r = await inner(url, init);
    const m = /\/(\d{8})\/(de|fr|it)\/xml\//.exec(url);
    if (!m || !r.ok) return r;
    const text = await r.text();
    writeFileSync(join(TMP, id, `${m[1]}_${m[2]}.xml`), text);
    return new Response(text, { status: r.status, headers: { 'content-type': 'application/xml' } });
  };
}

rmSync(TMP, { recursive: true, force: true });
const fetchEesv = recorder(EESV);
const bundle = await loadWork(EESV, { fetch: fetchEesv, DOMParser });
await checkUpdates(bundle, { fetch: fetchEesv });
const hits = await searchWorks('142.206', { fetch: fetchEesv });
if (!hits.some((h) => h.id === EESV)) throw new Error('Suche «142.206» findet die EESV nicht');

for (const { id, date, lang } of EXTRA) {
  const v = normalizeVersions(await sparql(Q.versions(workIri(id)), { fetch })).find((x) => x.date === date);
  const url = v && v.files[lang] && v.files[lang].xml;
  if (!url) throw new Error(`${id}: keine Datei zum ${date} (${lang})`);
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  mkdirSync(join(TMP, id), { recursive: true });
  writeFileSync(join(TMP, id, fileName(date, lang)), await r.text());
}

rmSync(OUT, { recursive: true, force: true });
renameSync(TMP, OUT);
for (const id of readdirSync(OUT)) {
  const files = readdirSync(join(OUT, id), { recursive: true }).map((f) => join(OUT, id, f)).filter((f) => statSync(f).isFile());
  console.log(`${id}: ${files.filter((f) => f.endsWith('.xml')).length} Volltexte, ${files.filter((f) => f.endsWith('.json')).length} Antworten, ${(files.reduce((n, f) => n + statSync(f).size, 0) / 1e6).toFixed(2)} MB`);
}
