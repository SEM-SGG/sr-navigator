// Tests für scripts/check-version.mjs: Eine Änderung am Navigator ohne neue Version fällt in «CI» auf. Kein Netz.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isBuildInput, isHigher, judgeVersion, runtimePackages } from '../../scripts/check-version.mjs';

const SCRIPT = join(resolve(dirname(fileURLToPath(import.meta.url)), '../..'), 'scripts/check-version.mjs');
const lock = (o = {}) => JSON.stringify({ version: '1.0.0', packages: { '': { version: '1.0.0' }, 'node_modules/preact': { version: '11.0.0', integrity: 'a' }, 'node_modules/esbuild': { version: '0.28.0', dev: true }, ...o } });
const at = (version, l = lock()) => ({ version, lock: l });

test('Eingaben des Baus', () => {
  for (const f of ['src/core/parser.js', 'src/app/i18n/de.js', 'data/library.json', 'build.mjs', 'build-fonts.mjs', 'release.config.json']) assert.ok(isBuildInput(f), f);
  for (const f of ['README.md', 'data/VALIDATION.md', 'scripts/build-data.mjs', 'test/core/refs.test.mjs', 'site/index.template.html', 'docs/sr-navigator-dokumentation.html', '.github/workflows/ci.yml', 'package.json']) assert.ok(!isBuildInput(f), f);
});

test('Versionen vergleichen', () => {
  assert.ok(isHigher('1.5.10', '1.5.9')); assert.ok(isHigher('2.0.0', '1.9.9'));
  assert.ok(!isHigher('1.5.1', '1.5.1')); assert.ok(!isHigher('1.4.9', '1.5.0'));
  assert.throws(() => isHigher('1.5', '1.5.0'), /Form 1\.2\.3/);
});

test('Änderung am Navigator braucht eine höhere Version, übrige Änderungen nicht', () => {
  assert.equal(judgeVersion({ before: at('1.0.0'), after: at('1.0.0'), files: ['MAINTAINING.md', 'test/core/refs.test.mjs'] }).ok, true);
  assert.equal(judgeVersion({ before: at('1.0.0'), after: at('1.0.1'), files: ['src/app/main.js'] }).ok, true);
  for (const v of ['1.0.0', '0.9.9']) {
    const r = judgeVersion({ before: at('1.0.0'), after: at(v), files: ['src/app/main.js', 'README.md'] });
    assert.equal(r.ok, false);
    assert.match(r.message, /nicht höher als auf main \(1\.0\.0\).*src\/app\/main\.js\./);
  }
});

test('package-lock.json: Laufzeitpakete zählen, Werkzeuge und die eigene Version nicht', () => {
  assert.deepEqual(runtimePackages(lock()), ['node_modules/preact 11.0.0 a']);
  const dev = lock({ 'node_modules/esbuild': { version: '0.29.0', dev: true }, '': { version: '1.0.1' } });
  assert.equal(judgeVersion({ before: at('1.0.0'), after: at('1.0.0', dev), files: ['package-lock.json'] }).ok, true);
  const run = lock({ 'node_modules/preact': { version: '11.1.0', integrity: 'b' } });
  assert.match(judgeVersion({ before: at('1.0.0'), after: at('1.0.0', run), files: ['package-lock.json'] }).message, /package-lock\.json \(Laufzeitpakete\)/);
});

test('Aufruf wie in «CI»: Merge mit main, Vergleich mit HEAD^1; lokal mit dem Vorgänger von origin/main', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sr-version-'));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid' };
  const git = (...args) => { const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8', env }); assert.equal(r.status, 0, r.stderr); };
  const put = (f, text, msg) => { writeFileSync(join(dir, f), text); if (msg) { git('add', '.'); git('commit', '--quiet', '-m', msg); } };
  const check = (...args) => spawnSync('node', [SCRIPT, ...args], { cwd: dir, encoding: 'utf8', env });
  const version = (v) => { put('package.json', JSON.stringify({ version: v })); put('package-lock.json', lock()); };
  git('init', '--quiet', '-b', 'main'); mkdirSync(join(dir, 'src'));
  version('1.0.0'); put('src/a.js', '1', 'Start');
  git('switch', '--quiet', '-c', 'zweig'); put('src/a.js', '2', 'Navigator geändert');
  git('switch', '--quiet', 'main'); put('README.md', 'main geht weiter', 'main');
  git('switch', '--quiet', '-c', 'merge'); git('merge', '--quiet', '--no-ff', '--no-edit', 'zweig');
  const bad = check('--base', 'HEAD^1');
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /src\/a\.js\.\n.*Erhöhe die Version/);
  // lokal, noch nicht committet
  git('switch', '--quiet', 'zweig'); git('update-ref', 'refs/remotes/origin/main', 'main');
  assert.equal(check().status, 1);
  version('1.0.1');
  assert.equal(check().status, 0);
  git('checkout', '--quiet', '-f', 'main'); put('src/neu.js', 'neue Datei, noch nicht erfasst');
  assert.equal(check().status, 1);
  assert.equal(check('--base').status, 1, 'unvollständiger Aufruf');
});
