// Tests für scripts/fetch-raw.mjs: Welche Volltexte lädt das Skript neu? Ohne Netz.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fetchWork, planDownloads, xmlUrls, rawName } from '../../scripts/fetch-raw.mjs';
import { AKN } from './helpers.mjs';

const F = 'https://fedlex.data.admin.ch/filestore/fedlex.data.admin.ch/eli/cc/2007/759/';
const url = (d, l, n = '') => `${F}${d}/${l}/xml/fedlex-data-admin-ch-eli-cc-2007-759-${d}-${l}-xml${n}.xml`;
const version = (date, files) => ({ date, files: Object.fromEntries(['de', 'fr', 'it'].map((l) => [l, { xml: files[l] || null, pdf: null, html: null }])) });

test('fetch-raw: ersetzte Datei wird neu geladen, unveränderte nicht', () => {
  const prev = { versions: [
    version('2026-06-12', { de: url('20260612', 'de', '-2'), fr: url('20260612', 'fr', '-2'), it: url('20260612', 'it', '-2') }),
    version('2026-10-01', { de: url('20261001', 'de'), fr: url('20261001', 'fr'), it: url('20261001', 'it') }),
  ] };
  const next = { versions: [
    prev.versions[0],
    version('2026-10-01', { de: url('20261001', 'de', '-1'), fr: url('20261001', 'fr', '-1'), it: url('20261001', 'it') }),
    version('2027-01-01', { de: url('20270101', 'de') }),
  ] };
  const present = new Set([...xmlUrls(prev).keys()]);
  const plan = planDownloads(prev, next, (n) => present.has(n));
  const by = Object.fromEntries(plan.map((p) => [p.name, p.action]));
  assert.deepEqual(by, {
    '20260612_de.xml': 'cached', '20260612_fr.xml': 'cached', '20260612_it.xml': 'cached',
    '20261001_de.xml': 'replaced', '20261001_fr.xml': 'replaced', '20261001_it.xml': 'cached',
    '20270101_de.xml': 'new',
  });
  const de = plan.find((p) => p.name === '20261001_de.xml');
  assert.equal(de.prevUrl, url('20261001', 'de'));
  assert.equal(de.url, url('20261001', 'de', '-1'));
});

test('fetch-raw: fehlende Datei wird geladen, ohne gespeicherte Adresse bleibt die vorhandene Datei', () => {
  const next = { versions: [version('2026-10-01', { de: url('20261001', 'de', '-1'), fr: url('20261001', 'fr', '-1') })] };
  const plan = planDownloads(null, next, (n) => n === '20261001_de.xml');
  assert.deepEqual(plan.map((p) => [p.name, p.action]), [['20261001_de.xml', 'unchecked'], ['20261001_fr.xml', 'new']]);
  assert.equal(rawName('2026-10-01', 'it'), '20261001_it.xml');
});

test('fetch-raw: defekte Antwort wird nicht gespeichert, eine defekte Datei im Zwischenspeicher neu geladen', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'sr-raw-')), dir = join(root, 'cc-2007-759');
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; rmSync(root, { recursive: true, force: true }); });
  t.mock.method(console, 'log', () => {});
  const good = AKN('<article eId="art_1"><num>Art. 1</num></article>', { date: '2026-10-01', lang: 'de' });
  const html = '<!DOCTYPE html><html><body>Wartungsarbeiten</body></html>';
  const cons = 'https://fedlex.data.admin.ch/eli/cc/2007/759/20261001';
  let file = good, versions = true, loads = 0;
  globalThis.fetch = async (u) => {
    if (!u.includes('sparqlendpoint')) { loads++; return { ok: true, status: 200, arrayBuffer: async () => Buffer.from(file) }; }
    const q = decodeURIComponent(u);
    const row = !versions ? null : /SELECT DISTINCT \?cons \?date/.test(q) ? { cons, date: '2026-10-01' }
      : /SELECT DISTINCT \?cons \?lang/.test(q) ? { cons, lang: 'http://publications.europa.eu/resource/authority/language/DEU', fmt: 'https://fedlex.data.admin.ch/vocabulary/user-format/xml', file: url('20261001', 'de') } : null;
    return { ok: true, status: 200, json: async () => ({ results: { bindings: row ? [Object.fromEntries(Object.entries(row).map(([k, value]) => [k, { value }]))] : [] } }) };
  };
  const run = () => fetchWork('cc/2007/759', { root, pause: 1 });
  const name = join(dir, '20261001_de.xml');

  for (const bad of [html, good.slice(0, -30), good.replace('language="de"', 'language="fr"')]) {
    file = bad; loads = 0;
    await assert.rejects(run(), /fedlex-data-admin-ch-eli-cc-2007-759-20261001-de-xml\.xml: /);
    assert.equal(loads, 4, 'vier Versuche');
    assert.ok(!existsSync(name) && !existsSync(join(dir, 'versions.json')), 'nichts gespeichert');
  }
  file = good;
  assert.deepEqual((await run()).plan.map((p) => p.action), ['new']);
  assert.deepEqual((await run()).plan.map((p) => p.action), ['cached']);
  // Zwischenspeicher aus einem früheren Lauf mit defekter Datei, Adresse unverändert
  writeFileSync(name, html);
  const again = await run();
  assert.deepEqual(again.done.map((d) => [d.name, d.action]), [['20261001_de.xml', 'defect']]);
  assert.equal(readFileSync(name, 'utf8'), good);
  // Leere Antwort: Fehler, die gespeicherte Liste bleibt
  versions = false;
  const stored = readFileSync(join(dir, 'versions.json'), 'utf8');
  await assert.rejects(run(), /Antwort von Fedlex ohne Fassungen/);
  assert.equal(readFileSync(join(dir, 'versions.json'), 'utf8'), stored);
});
