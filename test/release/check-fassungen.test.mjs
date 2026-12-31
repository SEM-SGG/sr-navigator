// Tests für scripts/check-fassungen.mjs: Antwortet Fedlex zu einem Erlass nicht, darf der Lauf nicht grün enden.
// Kein Netz: Eine Attrappe ersetzt fetch, test/release/gh-stub.sh ersetzt gh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkLibrary, report } from '../../scripts/check-fassungen.mjs';
import { currentVersion } from '../../scripts/lib/changelog.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const library = JSON.parse(readFileSync(join(ROOT, 'data/library.json'), 'utf8'));

/** Fassungen eines Erlasses, wie Fedlex sie führt: alle bekannten Daten der Bibliothek, ohne Dateien. */
const known = Object.fromEntries(library.order.map((id) => [id, library.works[id].timeline.map((t) => t.date)]));
const rowsOf = (id, dates) => dates.map((date) => ({ cons: { value: `https://fedlex.data.admin.ch/${id.replace('cc-', 'eli/cc/').replace(/-(\d+)$/, '/$1')}/${date.replace(/-/g, '')}` }, date: { value: date } }));

/**
 * Start von check-fassungen.mjs. down: Erlasse, zu denen Fedlex nicht antwortet; fresh: Erlass mit einer neuen Fassung;
 * empty: Erlasse, zu denen Fedlex eine leere Liste der Fassungen liefert (HTTP 200).
 * HTTP 429 statt 503, weil die Abfrage 5xx einige Sekunden lang wiederholt.
 */
function run({ down = [], fresh = null, empty = [] }, args = ['--issue']) {
  const dir = mkdtempSync(join(tmpdir(), 'sr-check-'));
  const bin = join(dir, 'bin'), stub = join(dir, 'stub'), mock = join(dir, 'fetch.mjs'), out = join(dir, 'befund.json');
  mkdirSync(bin); mkdirSync(stub);
  writeFileSync(join(bin, 'gh'), `#!/usr/bin/env bash\nexec bash "${join(ROOT, 'test/release/gh-stub.sh')}" "$@"\n`, { mode: 0o755 });
  writeFileSync(mock, `
    const path = (id) => 'eli/' + id.replace('cc-', 'cc/').replace('-', '/') + '>';
    globalThis.fetch = async (url, init) => {
      const q = decodeURIComponent(String(init.body));
      if (${JSON.stringify(down)}.some((id) => q.includes(path(id)))) return { ok: false, status: 429 };
      const all = ${JSON.stringify(Object.fromEntries(library.order.map((id) => [id, rowsOf(id, empty.includes(id) ? [] : [...known[id], ...(id === fresh ? ['2099-01-01'] : [])])])))};
      const id = Object.keys(all).find((x) => q.includes(path(x)));
      return { ok: true, status: 200, json: async () => ({ results: { bindings: q.includes('dateApplicability') ? all[id] : [] } }) };
    };`);
  const r = spawnSync('node', ['--import', pathToFileURL(mock).href, 'scripts/check-fassungen.mjs', ...args, '--out', out], {
    cwd: ROOT, encoding: 'utf8', env: { ...process.env, PATH: bin + ':' + process.env.PATH, GH_STUB_DIR: stub, ZUSTAENDIG: 'fachperson', GITHUB_ACTIONS: '' },
  });
  const issue = join(stub, 'issues/1/body'), meta = join(stub, 'meta/1.json');
  return { ...r, befund: existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : null, issue: existsSync(issue) ? readFileSync(issue, 'utf8') : null, assignees: existsSync(meta) ? JSON.parse(readFileSync(meta, 'utf8')).assignees : [] };
}

test('Ohne Befund und ohne Ausfall endet der Lauf grün, ohne Issue', () => {
  const r = run({});
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Keine neuen Fassungen\. Kein Issue\./);
  assert.equal(r.issue, null);
});

test('Antwortet Fedlex zu einem Erlass nicht, endet der Lauf rot, auch ohne Befund', () => {
  const r = run({ down: ['cc-2007-758'] });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Nicht geprüft: AIG \(SPARQL HTTP 429\)\. Eine neue Fassung dieser Erlasse bliebe unbemerkt\./);
  assert.match(r.stdout, /Keine neuen Fassungen in den geprüften Erlassen/);
  assert.equal(r.issue, null);
});

test('Leere Liste der Fassungen: Der Lauf endet rot und nennt den Grund, statt «keine neuen Fassungen» zu melden', () => {
  const one = run({ empty: ['cc-2021-734'] });
  assert.equal(one.status, 1);
  assert.match(one.stderr, /Nicht geprüft: EESV \(Antwort von Fedlex unvollständig: Sie enthält keine einzige Fassung\)/);
  assert.equal(one.issue, null);
  const all = run({ empty: library.order });
  assert.equal(all.status, 1);
  assert.doesNotMatch(all.stdout, /Keine neuen Fassungen/);
  assert.match(all.stderr, /Kein Erlass liess sich prüfen/);
});

test('Ausfall und Befund: Das Issue entsteht, ist zugewiesen und nennt den ungeprüften Erlass; der Lauf endet rot', () => {
  const r = run({ down: ['cc-2007-758'], fresh: 'cc-2007-759' });
  assert.equal(r.status, 1);
  assert.equal(r.befund.hasFindings, true);
  assert.match(r.issue, /\*\*Nicht geprüft: AIG\.\*\* Der Einbau wartet/);
  assert.match(r.issue, /1\. Januar 2099/);
  assert.deepEqual(r.assignees, ['fachperson']);
});

test('Befund ohne Ausfall: Issue zugewiesen, Lauf grün; kein Erlass prüfbar: rot ohne Issue', () => {
  const ok = run({ fresh: 'cc-2007-759' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.doesNotMatch(ok.issue, /Nicht geprüft/);
  assert.deepEqual(ok.assignees, ['fachperson']);
  assert.equal(ok.befund.issue, 1);
  assert.equal(ok.befund.version, currentVersion(readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8')), 'Version für den Fingerabdruck');
  const none = run({ down: library.order, fresh: 'cc-2007-759' });
  assert.equal(none.status, 1);
  assert.match(none.stderr, /Kein Erlass liess sich prüfen/);
  assert.equal(none.issue, null);
});

test('Gescheiterte Erlasse werden nach der Wartezeit erneut geprüft, die übrigen nicht', async () => {
  const asked = {};
  const fetch = async (url, init) => {
    const id = library.order.find((x) => decodeURIComponent(init.body).includes(x.replace('cc-', 'eli/cc/').replace(/-(\d+)$/, '/$1') + '>'));
    asked[id] = (asked[id] || 0) + 1;
    if (id === 'cc-2007-758' && asked[id] <= 2) return { ok: false, status: 429 };
    const versions = decodeURIComponent(init.body).includes('dateApplicability');
    return { ok: true, status: 200, json: async () => ({ results: { bindings: versions ? rowsOf(id, known[id]) : [] } }) };
  };
  const rows = await checkLibrary(library, { fetch, pauses: [1, 1, 1] });
  assert.deepEqual(rows.map((r) => r.id), library.order, 'Reihenfolge bleibt');
  assert.ok(rows.every((r) => !r.error));
  assert.deepEqual(asked, { 'cc-2007-758': 4, 'cc-2007-759': 2, 'cc-2018-493': 2, 'cc-1999-358': 2, 'cc-2021-734': 2 });
  assert.doesNotMatch(report(rows, { generated: '2026-11-18', today: '2026-12-21' }), /Nicht geprüft/);
});
