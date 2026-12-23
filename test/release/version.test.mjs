// Die Version steht nur in CHANGELOG.md (scripts/lib/changelog.mjs). Kein Netz.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { currentVersion, isHigher } from '../../scripts/lib/changelog.mjs';

const read = (f) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const OLD = '## 1.3.0 (18. November 2026)\n\n- alt\n\n## 1.2.1\n\n- älter\n';

test('currentVersion: Version des obersten Abschnitts, auch mit Einleitung und Zeilenenden von Windows', () => {
  assert.equal(currentVersion('# Änderungen\n\n## 1.3.1 (2. Dezember 2026)\n\n- neu\n\n' + OLD), '1.3.1');
  assert.equal(currentVersion('# Änderungen\n\nEinleitung.\n\n' + OLD), '1.3.0');
  assert.equal(currentVersion('## 1.10.0 (1. März 2027)\r\n\r\n- neu\r\n\r\n## 1.9.9 (x)\r\n- alt\r\n'), '1.10.0');
});

test('currentVersion: falsche Überschrift, leerer Abschnitt und Abschnitt an der falschen Stelle fallen mit Zeile auf', () => {
  const bad = (md, re) => assert.throws(() => currentVersion(md), re);
  for (const h of ['1.4 (2. Dezember 2026)', '1.3.1', '1.3.1 (Datum)', '1.3.1 2. Dezember 2026', 'v1.3.1 (2. Dezember 2026)', 'Unveröffentlicht', '2026.12.02 (Dezember)']) {
    bad(`# Änderungen\n\n## ${h}\n\n- neu\n\n${OLD}`, /CHANGELOG\.md, Zeile 3: Die oberste Überschrift «## .*» hat nicht die Form «## 1\.2\.3 \(2\. Dezember 2026\)»/);
  }
  bad(`# Änderungen\n\n## 1.3.1 (2. Dezember 2026)\n\n${OLD}`, /Zeile 3: Der Abschnitt .* ist leer/);
  // Nummer nicht erhöht oder vertippt: Ohne diese Prüfung ginge eine alte Nummer als neueste Release hinaus.
  bad(`## 1.3.0 (2. Dezember 2026)\n\n- neu\n\n${OLD}`, /Zeile 1: Die oberste Version 1\.3\.0 ist nicht höher als 1\.3\.0 in Zeile 5/);
  bad(`## 1.2.9 (2. Dezember 2026)\n\n- neu\n\n${OLD}`, /1\.2\.9 ist nicht höher als 1\.3\.0/);
  // Neuer Abschnitt unter dem bisher obersten eingefügt
  bad(`${OLD}\n## 1.3.1 (2. Dezember 2026)\n\n- neu\n`, /1\.3\.0 ist nicht höher als 1\.3\.1/);
  bad('# Änderungen\n', /kein Abschnitt gefunden/);
});

test('Versionen vergleichen', () => {
  assert.ok(isHigher('1.5.10', '1.5.9')); assert.ok(isHigher('2.0.0', '1.9.9'));
  assert.ok(!isHigher('1.5.1', '1.5.1')); assert.ok(!isHigher('1.4.9', '1.5.0'));
  assert.throws(() => isHigher('1.5', '1.5.0'), /Form 1\.2\.3/);
});

test('Keine zweite Quelle: package.json und package-lock.json nennen keine Version des Navigators', () => {
  const lock = JSON.parse(read('package-lock.json'));
  const hint = 'Die Version steht nur in CHANGELOG.md. Lösche das Feld «version»; «npm version» wird nicht verwendet.';
  assert.equal(JSON.parse(read('package.json')).version, undefined, `package.json: ${hint}`);
  assert.equal(lock.version, undefined, `package-lock.json: ${hint}`);
  assert.equal(lock.packages[''].version, undefined, `package-lock.json: ${hint}`);
});

test('Workflow «Release»: startet bei CHANGELOG.md und der Produktdokumentation, baut die Seite mit installierten Paketen', () => {
  const yml = read('.github/workflows/release.yml');
  const paths = /\n    paths:\n((?:      - .*\n)+)/.exec(yml)[1].trim().split('\n').map((l) => l.trim().slice(2));
  for (const p of ['CHANGELOG.md', 'site/**', 'docs/sr-navigator-dokumentation.html', 'docs/dokumentation/**', 'scripts/lib/dokumentation.mjs', 'scripts/lib/dokumentation-daten.mjs']) assert.ok(paths.includes(p), `${p} fehlt unter paths`);
  // Die Schriften der Dokumentation stammen aus node_modules.
  const pages = yml.slice(yml.indexOf('\n  pages:'));
  assert.ok(pages.indexOf('run: npm ci') > 0 && pages.indexOf('run: npm ci') < pages.indexOf('scripts/build-site.mjs'), 'npm ci fehlt vor build-site.mjs');
});
