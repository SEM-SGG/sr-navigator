// Workflow «CI»: Der Sammeljob «Tests and build» wartet auf jeden Job, und jede Gruppe der Browsertests läuft. Kein Netz.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { GROUPS, groupFilter } from '../app/browser-groups.mjs';

const yml = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
const list = (re) => { const m = re.exec(yml); assert.ok(m, `${re} fehlt in ci.yml`); return m[1].split(',').map((s) => s.trim()); };
const jobs = [...yml.slice(yml.indexOf('\njobs:')).matchAll(/^ {2}([\w-]+):$/gm)].map((m) => m[1]);
const gate = yml.slice(yml.indexOf('\n  gate:'));

test('«Tests and build» wartet auf alle anderen Jobs und läuft immer', () => {
  assert.equal(jobs.at(-1), 'gate');
  assert.deepEqual(list(/\n {4}needs: \[(.+)\]\n/), jobs.slice(0, -1));
  assert.match(gate, /\n {4}name: Tests and build\n {4}if: always\(\)\n/);
});

test('«Tests and build» ist nur grün, wenn jeder Teil bestanden hat', () => {
  const script = /\n {8}run: \|\n((?: {10}.*\n)+)/.exec(gate)[1].replace(/^ {10}/gm, '');
  const status = (...results) => spawnSync('bash', ['-e', '-c', script], { env: { ...process.env, RESULTS: JSON.stringify(Object.fromEntries(results.map((result, i) => [`job${i}`, { result, outputs: {} }]))) } }).status;
  assert.equal(status('success', 'success'), 0);
  for (const bad of ['failure', 'cancelled', 'skipped']) assert.equal(status('success', bad), 1, bad);
  assert.equal(status(), 1, 'ohne Teile');
});

test('«CI» startet jede Gruppe der Browsertests', () => {
  assert.deepEqual(list(/\n {8}group: \[(.+)\]\n/), GROUPS);
});

test('Gruppen der Browsertests: jeder Test läuft in genau einer Gruppe, auch ein neuer', () => {
  const groupsOf = (title) => GROUPS.filter((g) => { const f = groupFilter(g); return f.grep.test(title) && !(f.grepInvert || []).some((re) => re.test(title)); });
  const cases = {
    'chrome layout.spec.mjs Layoutprüfung DE bei 1024 px, alle Ansichten': 'layout-de',
    'chrome layout.spec.mjs Layoutprüfung IT bei 1920 px, alle Ansichten': 'layout-it',
    'chrome layout.spec.mjs Layoutprüfung EN bei 1024 px, alle Ansichten': 'uebrige',
    'chrome sr.spec.mjs Kein rohes Markup in der Oberfläche: alle Einheiten von cc-2007-758': 'wortlaut',
    'chrome refs.spec.mjs Verweise in FR und IT': 'verweise',
    'chrome release.spec.mjs Kopfzeile: Etikett BETA': 'version',
    'chrome neu.spec.mjs Ein neuer Test': 'uebrige',
  };
  for (const [title, group] of Object.entries(cases)) assert.deepEqual(groupsOf(title), [group], title);
  assert.deepEqual(groupFilter(undefined), {});
  assert.throws(() => groupFilter('gibt-es-nicht'), /unbekannt/);
});
