// Prüft für alle eingebetteten Erlasse, ob Fedlex neue Fassungen oder ersetzte Dateien führt, die in data/library.json fehlen.
// Nutzt dieselbe Abfrage wie die Ansicht «Aktualisieren» des Navigators (src/core/fedlex.js, checkUpdates).
// Aufruf im Wurzelverzeichnis:
//   node scripts/check-fassungen.mjs            gibt den Befund als Markdown aus (Trockenlauf)
//   node scripts/check-fassungen.mjs --issue    eröffnet oder aktualisiert zusätzlich ein Issue im Repository (gh, GH_TOKEN, GH_REPO)
//   node scripts/check-fassungen.mjs --out befund.json   schreibt zusätzlich den Befund als JSON (für scripts/apply-fassungen.mjs)
// Ohne Befund entsteht kein Issue. Ein offenes Issue mit demselben Titel wird aktualisiert statt verdoppelt. Das Issue geht
// an die zuständige Person (scripts/lib/github.mjs).
// Exit-Code 1, wenn sich auch nur ein Erlass nicht prüfen liess: Sonst bliebe eine neue Fassung dieses Erlasses unbemerkt,
// und der Einbau, der immer alle Erlasse lädt, entstünde aus einem unvollständigen Befund.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkUpdates } from '../src/core/fedlex.js';
import { currentVersion } from './lib/changelog.mjs';
import { befundTable, fingerprint, joinDe } from './lib/fassungen.mjs';
import { gh, annotate, assign } from './lib/github.mjs';

export const ISSUE_TITLE = 'Neue Fassungen auf Fedlex';

const fmt = (iso) => new Intl.DateTimeFormat('de-CH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso + 'T12:00:00Z'));
const page = (work) => String(work.eli || '').replace('https://fedlex.data.admin.ch/', 'https://www.fedlex.admin.ch/') + '/de';

/**
 * Befund je Erlass: { id, abbr, sr, url, newVersions: [Datum], newFiles: [{ date, lang, url }],
 * changedFiles: [{ stage, lang, url }], error }. url: neue Datei-Adresse (XML) bei Fedlex.
 * pauses: Wartezeiten in Millisekunden, nach denen gescheiterte Erlasse erneut geprüft werden.
 */
export async function checkLibrary(library, { fetch, pauses = [] } = {}) {
  const ids = library.order || Object.keys(library.works);
  const rows = new Map();
  for (const id of ids) rows.set(id, await checkWork(library, id, { fetch }));
  for (const ms of pauses) {
    const again = ids.filter((id) => rows.get(id).error);
    if (!again.length) break;
    console.error(`Nicht geprüft: ${again.map((id) => `${rows.get(id).abbr} (${rows.get(id).error})`).join(', ')}. Neuer Versuch in ${Math.round(ms / 1000)} Sekunden.`);
    await new Promise((r) => setTimeout(r, ms));
    for (const id of again) rows.set(id, await checkWork(library, id, { fetch }));
  }
  return ids.map((id) => rows.get(id));
}

async function checkWork(library, id, { fetch }) {
  const bundle = library.works[id];
  const w = bundle.work;
  const row = { id, abbr: (w.abbr && w.abbr.de) || id, sr: w.sr || '', url: page(w), newVersions: [], newFiles: [], changedFiles: [], error: null };
  try {
    const r = await checkUpdates(bundle, { fetch });
    row.newVersions = r.newVersions.map((v) => v.date).sort();
    row.newFiles = r.newVersions.flatMap((v) => bundle.langs.map((l) => ({ date: v.date, lang: l, url: (v.files && v.files[l] && v.files[l].xml) || null }))).filter((f) => f.url);
    row.changedFiles = r.changedFiles.map((c) => ({ stage: c.stage, lang: c.lang, url: c.url }));
  } catch (e) {
    row.error = e.message || String(e);
  }
  return row;
}

export const hasFindings = (rows) => rows.some((r) => r.newVersions.length || r.changedFiles.length);

/** Text des Issues. generated: Stand der Bibliothek (JJJJ-MM-TT), today: Datum der Prüfung. */
export function report(rows, { generated, today }) {
  const lines = [`Prüfung vom ${fmt(today)}. Die eingebetteten Erlasse haben den Stand vom ${generated ? fmt(generated) : 'unbekannten Datum'}.`, ''];
  lines.push(befundTable(rows));
  const failed = rows.filter((r) => r.error);
  if (failed.length) lines.push('', `**Nicht geprüft: ${joinDe(failed.map((r) => r.abbr))}.** Der Einbau wartet, bis sich alle Erlasse prüfen lassen. Starte den Workflow «Fassungen» später unter **Actions** über **Run workflow** neu.`);
  lines.push('', 'Der Workflow «Fassungen» baut die Fassungen ein und eröffnet dazu einen Pull Request. Er schliesst dieses Issue beim Zusammenführen. Fehlt der Pull Request, stehen die Schritte von Hand in `MAINTAINING.md`, Abschnitt «Neue Fassung einbauen».');
  return lines.join('\n');
}

async function main() {
  const root = new URL('../', import.meta.url);
  const library = JSON.parse(readFileSync(new URL('data/library.json', root), 'utf8'));
  const version = currentVersion(readFileSync(new URL('CHANGELOG.md', root), 'utf8'));
  const outAt = process.argv.indexOf('--out');
  const outFile = outAt > 0 ? process.argv[outAt + 1] : null;
  const rows = await checkLibrary(library, { pauses: process.env.GITHUB_ACTIONS === 'true' ? [60000, 120000] : [] });
  const today = new Date().toISOString().slice(0, 10);
  const body = report(rows, { generated: library.generated, today });
  console.log(body);
  const befund = { today, generated: library.generated, version, rows, hasFindings: hasFindings(rows), fingerprint: fingerprint(rows, { version }), issue: null };
  const save = () => { if (outFile) writeFileSync(outFile, JSON.stringify(befund, null, 1)); };
  const failed = rows.filter((r) => r.error);
  if (failed.length) {
    process.exitCode = 1;
    annotate('error', failed.length === rows.length ? 'Kein Erlass liess sich prüfen. Starte den Workflow «Fassungen» später über Run workflow neu.'
      : `Nicht geprüft: ${failed.map((r) => `${r.abbr} (${r.error})`).join(', ')}. Eine neue Fassung dieser Erlasse bliebe unbemerkt. Starte den Workflow «Fassungen» später über Run workflow neu.`);
    if (failed.length === rows.length) return;
  }
  if (!befund.hasFindings) { save(); console.log(failed.length ? '\nKeine neuen Fassungen in den geprüften Erlassen. Kein Issue.' : '\nKeine neuen Fassungen. Kein Issue.'); return; }
  if (!process.argv.includes('--issue')) { save(); console.log('\nTrockenlauf: kein Issue. Mit --issue eröffnet das Skript eines.'); return; }
  const file = join(mkdtempSync(join(tmpdir(), 'sr-fassungen-')), 'body.md');
  writeFileSync(file, body);
  const open = JSON.parse(gh(['issue', 'list', '--state', 'open', '--limit', '100', '--json', 'number,title']));
  const hit = open.find((i) => i.title === ISSUE_TITLE);
  if (hit) { gh(['issue', 'edit', String(hit.number), '--body-file', file]); befund.issue = hit.number; console.log(`\nIssue #${hit.number} aktualisiert.`); }
  else {
    const url = gh(['issue', 'create', '--title', ISSUE_TITLE, '--body-file', file]).trim();
    const n = /\/issues\/(\d+)/.exec(url);
    befund.issue = n ? Number(n[1]) : null;
    console.log(`\nIssue eröffnet: ${url}`);
  }
  if (befund.issue) assign(befund.issue);
  save();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
