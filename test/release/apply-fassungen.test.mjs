// Test für scripts/apply-fassungen.mjs, Schritt «Version und Changelog»: Der Einbau legt die neue Version nur in CHANGELOG.md
// an. Abruf, Bau und Prüfberichte sind durch Attrappen ersetzt (eigene Tests in test/core/ und im Workflow). Kein Netz.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, cpSync, symlinkSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { currentVersion, changelogSection } from '../../scripts/lib/changelog.mjs';
import { bumpPatch } from '../../scripts/lib/fassungen.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

test('Einbau: neue Version steht zuoberst in CHANGELOG.md, package.json und Dokumentation bleiben unverändert', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'sr-einbau-test-')));
  for (const f of ['scripts', 'src/core', 'docs/sr-navigator-dokumentation.html', 'package.json', 'package-lock.json', 'CHANGELOG.md', 'release.config.json']) {
    mkdirSync(join(dir, f, '..'), { recursive: true });
    cpSync(join(ROOT, f), join(dir, f), { recursive: true });
  }
  for (const f of ['data', 'node_modules']) symlinkSync(join(ROOT, f), join(dir, f));
  const id = 'cc-2007-759';
  const work = JSON.parse(readFileSync(join(ROOT, 'data/library.json'), 'utf8')).works[id];
  const stage = work.stages.at(-1).id;
  const url = 'https://example.invalid/neu.xml';
  const done = work.langs.map((l) => ({ action: 'replaced', name: `${stage}_${l}.xml`, before: 10, bytes: 11, prevUrl: 'https://example.invalid/alt.xml' }));
  writeFileSync(join(dir, 'scripts/fetch-raw.mjs'), `export const fetchWork = async (id) => ({ done: id === '${id}' ? ${JSON.stringify(done)} : [] });\n`);
  writeFileSync(join(dir, 'scripts/fetch-meta.mjs'), 'export const fetchMeta = async () => ({ diffs: [], missingFiles: [] });\n');
  for (const f of ['build-data', 'validate', 'validate-refs']) writeFileSync(join(dir, `scripts/${f}.mjs`), '');
  const row = { id, abbr: 'VZAE', sr: '142.201', url: 'https://www.fedlex.admin.ch/eli/cc/2007/759/de', newVersions: [], newFiles: [], changedFiles: work.langs.map((lang) => ({ stage, lang, url })), error: null };
  writeFileSync(join(dir, 'befund.json'), JSON.stringify({ rows: [row], issue: 7, fingerprint: 'aaaaaaaaaaaaaaaa' }));
  const read = (f, d = dir) => readFileSync(join(d, f), 'utf8');

  const r = spawnSync(process.execPath, [join(dir, 'scripts/apply-fassungen.mjs'), '--befund', join(dir, 'befund.json'), '--out', join(dir, 'out'), '--today', '2027-01-04'], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const before = currentVersion(read('CHANGELOG.md', ROOT)), next = bumpPatch(before);
  const md = read('CHANGELOG.md');
  assert.equal(currentVersion(md), next);
  assert.match(md, new RegExp(`^# Änderungen\\n\\n## ${next.replace(/\./g, '\\.')} \\(4\\. Januar 2027\\)\\n\\n- VZAE \\(SR 142\\.201\\), Stand vom `));
  assert.ok(md.endsWith(read('CHANGELOG.md', ROOT).replace('# Änderungen\n\n', '')), 'frühere Abschnitte bleiben');
  const e = JSON.parse(read('out/einbau.json'));
  assert.deepEqual([e.versionBefore, e.version, e.error], [before, next, null]);
  assert.equal(e.changelog, changelogSection(md, next));
  assert.match(e.subject, new RegExp(`^SR-Navigator ${next.replace(/\./g, '\\.')}: `));
  for (const f of ['package.json', 'package-lock.json', 'docs/sr-navigator-dokumentation.html']) assert.equal(read(f), read(f, ROOT), f);
  // Die übrigen Skripte lesen die neue Version aus derselben Datei.
  assert.equal(spawnSync(process.execPath, [join(dir, 'scripts/release-info.mjs'), '--version'], { encoding: 'utf8' }).stdout.trim(), next);
});
