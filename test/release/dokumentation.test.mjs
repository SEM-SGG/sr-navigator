// Produktdokumentation: Text und Bilder getrennt im Repository, eine einzige Datei auf der Projektseite
// (scripts/lib/dokumentation.mjs, scripts/check-dokumentation.mjs). Kein Netz.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, cpSync, writeFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOC_FILE, DOC_IMAGES, checkDoc, readDoc, renderDoc } from '../../scripts/lib/dokumentation.mjs';
import { DATA_NAMES, dataValues } from '../../scripts/lib/dokumentation-daten.mjs';
import { fontFaceCss } from '../../build-fonts.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SAMPLE = [
  '<title>SR-Navigator (v{{VERSION}})</title>', '{{FAVICON}}', '<style>{{FONTS}}</style>',
  '<span>Version {{VERSION}} · Datenstand Fedlex: 18. November 2026</span>', '<span>Versione {{VERSION}}</span>',
  '<p>Fassung vom 15.06.2025, Art. 1.2.3 bleibt, 2026.11.18 auch.</p>',
  '<script>const SHOTS = {"a":{"de":"dokumentation/a-de.webp"}}; if (x) { y = {z: {}}}</script>',
  DATA_NAMES.map((n) => `<b>{{${n}}}</b>`).join(''),
].join('\n');

test('checkDoc: gültiger Text ohne Meldung, mit Zahl der Versionsstellen und Bilder', () => {
  assert.deepEqual(checkDoc(SAMPLE, ['a-de.webp']), { problems: [], versions: 3, images: 1 });
});

test('checkDoc: feste Version, beschädigter Platzhalter, fehlendes und überzähliges Bild mit Zeile und Behebung', () => {
  const only = (html, files, re) => { const { problems } = checkDoc(html, files); assert.equal(problems.length, 1, problems.join('\n')); assert.match(problems[0], re); };
  const img = ['a-de.webp'];
  only(SAMPLE.replace('Versione {{VERSION}}', 'Versione 1.4.0'), img, /^docs\/sr-navigator-dokumentation\.html, Zeile 5: Die Version 1\.4\.0 steht fest im Text\. Schreibe \{\{VERSION\}\}/);
  only(SAMPLE.replace('(v{{VERSION}})', '(v1.4.0)'), img, /Zeile 1: Die Version 1\.4\.0/);
  for (const broken of ['{{VERSION}', '{VERSION}}', '{VERSION}', 'VERSION}}', '{{Version}}', '{{VERSON}}', '{{ VERSION }}']) {
    only(SAMPLE.replace('Versione {{VERSION}}', `Versione ${broken}`), img, /Zeile 5: «.*» ist kein gültiger Platzhalter/);
  }
  only(SAMPLE.replace('{{FONTS}}', ''), img, /Der Platzhalter \{\{FONTS\}\} fehlt/);
  // Datenstand und Zahlen: Wer den Platzhalter durch einen festen Wert ersetzt, sieht es sofort.
  only(SAMPLE.replace('{{DATA_DATE_FR}}', '18 novembre 2026'), img, /Der Platzhalter \{\{DATA_DATE_FR\}\} fehlt/);
  only(SAMPLE.replace('{{COUNT_VERSIONS_IT}}', '187'), img, /Der Platzhalter \{\{COUNT_VERSIONS_IT\}\} fehlt/);
  only(SAMPLE, [], /Zeile 7: Das Bild docs\/dokumentation\/a-de\.webp fehlt/);
  only(SAMPLE, ['a-de.webp', 'a-de (1).webp'], /^docs\/dokumentation\/a-de \(1\)\.webp: Der Text verwendet dieses Bild nicht/);
  only(SAMPLE.replace('a-de.webp', 'a-de.tiff'), ['a-de.tiff'], /kein bekanntes Format/);
  only(SAMPLE + '\n<img src="data:image/webp;base64,AAAA">', img, /Zeile 9: Eine Datei ist in den Text eingebettet/);
});

test('Dokumentation im Repository: gültig und klein genug für den Editor im Browser', () => {
  const { html, files } = readDoc(ROOT);
  const r = checkDoc(html, files);
  assert.deepEqual(r.problems, []);
  assert.ok(r.versions >= 4, `nur ${r.versions} Stellen mit {{VERSION}}`);
  assert.equal(r.images, files.length);
  // GitHub bearbeitet Textdateien im Browser bis 1 MB. 512 KB lassen Raum, eingebettete Bilder fielen hier auf.
  assert.ok(statSync(join(ROOT, DOC_FILE)).size < 512 * 1024, 'Text grösser als 512 KB');
});

test('renderDoc: eine einzige Datei ohne Verweise auf Dateien daneben, Bilder und Schriften unverändert enthalten', () => {
  const out = renderDoc(ROOT, { version: '9.8.7' });
  const { html, files } = readDoc(ROOT);
  assert.doesNotMatch(out, /\{\{|"dokumentation\//);
  assert.equal(out.split('9.8.7').length - 1, checkDoc(html, files).versions);
  assert.ok(out.includes(fontFaceCss(ROOT, { display: 'swap' })), 'Schriften fehlen');
  const embedded = [...out.matchAll(/"data:image\/webp;base64,([A-Za-z0-9+/=]+)"/g)].map((m) => Buffer.from(m[1], 'base64'));
  assert.equal(embedded.length, files.length);
  for (const f of files) assert.ok(embedded.some((b) => b.equals(readFileSync(join(ROOT, DOC_IMAGES, f)))), f);
  // Ohne die eingesetzten Teile bleibt genau der Text aus dem Repository.
  const values = { VERSION: '9.8.7', ...dataValues(JSON.parse(readFileSync(join(ROOT, 'data/library.json'), 'utf8'))) };
  const text = (s) => s.replace(/\{\{(\w+)\}\}/g, (_, n) => values[n]);
  assert.equal(out.slice(out.indexOf('<body')).replace(/"data:image[^"]*"/g, '""'), text(html.slice(html.indexOf('<body'))).replace(/"dokumentation\/[^"]*"/g, '""'));
  assert.throws(() => renderDoc(ROOT, { version: '1.4' }), /Form 1\.2\.3/);
});

test('check-dokumentation.mjs: grün ohne installierte Pakete, rot bei fehlendem Bild oder Text', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'sr-doku-')));
  for (const f of ['scripts/check-dokumentation.mjs', 'scripts/lib/dokumentation.mjs', 'scripts/lib/dokumentation-daten.mjs', 'scripts/lib/favicon.mjs', 'src/core', 'package.json', 'build-fonts.mjs']) { mkdirSync(join(dir, f, '..'), { recursive: true }); cpSync(join(ROOT, f), join(dir, f), { recursive: true }); }
  mkdirSync(join(dir, DOC_IMAGES), { recursive: true });
  writeFileSync(join(dir, DOC_FILE), SAMPLE);
  writeFileSync(join(dir, DOC_IMAGES, 'a-de.webp'), 'x');
  writeFileSync(join(dir, DOC_IMAGES, '.DS_Store'), 'x');
  const run = (...a) => spawnSync(process.execPath, [join(dir, 'scripts/check-dokumentation.mjs'), ...a], { cwd: dir, encoding: 'utf8' });
  const green = run();
  assert.equal(green.status, 0, green.stderr);
  assert.match(green.stdout, /3 Stellen mit \{\{VERSION\}\}, 1 Bilder/);
  assert.equal(run('--fix').status, 1, 'Option aus der früheren Fassung');
  rmSync(join(dir, DOC_IMAGES, 'a-de.webp'));
  const red = run();
  assert.equal(red.status, 1);
  assert.match(red.stderr, /a-de\.webp fehlt/);
  rmSync(join(dir, DOC_FILE));
  assert.match(run().stderr, /docs\/sr-navigator-dokumentation\.html fehlt/);
});
