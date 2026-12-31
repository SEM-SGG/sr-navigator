// Test für build.mjs: Der Bau verwendet immer src/core und data/library.json. Fehlt etwas davon, endet er mit Fehler und
// schreibt keine Datei, statt still auf anderen Code auszuweichen. Gebaut wird in einer Kopie, ohne Netz.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** Kopie mit allem, was der Bau liest; prepare ändert sie vor dem Bau. Ergebnis { status, stderr, html }, html null ohne Datei. */
function buildCopy(t, prepare) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'sr-bau-test-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const f of ['build.mjs', 'build-fonts.mjs', 'package.json', 'CHANGELOG.md', 'release.config.json', 'scripts/lib', 'src', 'data/library.json']) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    cpSync(join(ROOT, f), join(dir, f), { recursive: true });
  }
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
  prepare(dir);
  const r = spawnSync(process.execPath, ['build.mjs', '--built', '2026-06-01'], { cwd: dir, encoding: 'utf8' });
  const out = join(dir, 'dist/sr-navigator.html');
  return { status: r.status, stderr: r.stderr, html: existsSync(out) ? readFileSync(out, 'utf8') : null };
}

test('Bau: ein Satz in data/STATUS.md ändert den Navigator nicht', (t) => {
  const plain = buildCopy(t, () => {});
  assert.equal(plain.status, 0, plain.stderr);
  const withStatus = buildCopy(t, (dir) => writeFileSync(join(dir, 'data/STATUS.md'), 'Die Funktion loadWork ist noch nicht lauffähig.\n'));
  assert.equal(withStatus.status, 0, withStatus.stderr);
  assert.ok(plain.html && plain.html === withStatus.html, 'beide Dateien sind bytegleich');
});

test('Bau: Die Content-Security-Policy erlaubt nur das eigene Skript, anhand seines Hashs', (t) => {
  const { status, stderr, html } = buildCopy(t, () => {});
  assert.equal(status, 0, stderr);
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(html)[1];
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(scripts.length, 1, 'genau ein ausführbares Skript');
  const hash = createHash('sha256').update(scripts[0], 'utf8').digest('base64');
  assert.deepEqual(csp.split('; ').filter((d) => d.startsWith('script-src')), [`script-src 'sha256-${hash}'`]);
});

test('Bau: fehlt eine Funktion in src/core, bricht er ab und schreibt nichts', (t) => {
  const r = buildCopy(t, (dir) => {
    const f = join(dir, 'src/core/model.js');
    const s = readFileSync(f, 'utf8');
    assert.ok(s.includes('export function unitActs('));
    writeFileSync(f, s.replace('export function unitActs(', 'function unitActs('));
  });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /unitActs/);
  assert.equal(r.html, null);
});

test('Bau: fehlt data/library.json, bricht er ab und schreibt nichts', (t) => {
  const r = buildCopy(t, (dir) => rmSync(join(dir, 'data/library.json')));
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /library\.json/);
  assert.equal(r.html, null);
});
