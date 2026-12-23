// Datenstand, Zahlen und Tabelle der eingebetteten Erlasse in der Produktdokumentation
// (scripts/lib/dokumentation-daten.mjs). Die Erwartungen gelten für jeden Datenstand, damit ein Einbau neuer Fassungen
// keinen Test bricht. Kein Netz.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DATA_NAMES, dataValues, dateText, libraryChart, libraryFigures } from '../../scripts/lib/dokumentation-daten.mjs';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const LIB = JSON.parse(read('data/library.json'));
/** Kopie der Bibliothek mit geändertem Abrufdatum und auf Wunsch weiteren Änderungen je Erlass; ohne den Wortlaut zu kopieren. */
const withLib = (fetched, change = (b) => b) => ({ ...LIB, works: Object.fromEntries(LIB.order.map((id, i) => [id, change({ ...LIB.works[id], fetched }, i)])) });
const dayBefore = (iso) => new Date(Date.parse(iso) - 864e5).toISOString().slice(0, 10);

test('Kennzahlen: Summen und Zeilen je Erlass entsprechen der Bibliothek', () => {
  const f = libraryFigures(LIB);
  const works = LIB.order.map((id) => LIB.works[id]);
  assert.deepEqual(f.rows.map((r) => [r.sr, r.versions, r.xml, r.units]), works.map((b) => [b.work.sr, b.timeline.length, b.timeline.filter((t) => t.stage).length, Object.keys(b.units).length]));
  assert.equal(f.versions, works.flatMap((b) => b.timeline).length);
  assert.equal(f.xml, works.flatMap((b) => b.stages).length);
  assert.equal(f.units, works.flatMap((b) => Object.keys(b.units)).length);
  for (const l of ['de', 'fr', 'it']) { assert.ok(f.rows.every((r) => r.refs[l] > 0), l); assert.equal(f.refs[l], f.rows.reduce((n, r) => n + r.refs[l], 0)); }
});

test('Kennzahlen: eine neue Fassung ohne Wortlaut zählt nur bei den Fassungen', () => {
  const a = libraryFigures(LIB);
  const b = libraryFigures({ ...LIB, works: { ...LIB.works, [LIB.order[1]]: { ...LIB.works[LIB.order[1]], timeline: [...LIB.works[LIB.order[1]].timeline, { date: '2030-01-01', stage: null }] } } });
  assert.deepEqual([b.versions, b.xml, b.units], [a.versions + 1, a.xml, a.units]);
  assert.equal(b.rows[1].versions, a.rows[1].versions + 1);
});

test('Datenstand: ältester Abruf, noch nicht geltende Fassungen bezogen auf dieses Datum', () => {
  assert.equal(libraryFigures(withLib('2031-05-02', (b, i) => (i === 2 ? { ...b, fetched: '2031-05-01' } : b))).date, '2031-05-01');
  assert.ok(libraryFigures(withLib('2999-01-01')).rows.every((r) => r.future.length === 0));
  const last = LIB.works[LIB.order[0]].stages.map((s) => s.date).sort().at(-1);
  assert.deepEqual(libraryFigures(withLib(dayBefore(last))).rows[0].future, [last]);
  assert.deepEqual(libraryFigures(withLib(last)).rows[0].future, [], 'am Tag des Inkrafttretens gilt die Fassung');
  assert.equal(libraryFigures({ ...withLib(null), generated: '2031-05-03' }).date, '2031-05-03');
  assert.throws(() => libraryFigures({ ...withLib(null), generated: null }), /Datum des Abrufs fehlt/);
});

test('Datum in drei Sprachen, mit «1er» und «1°»', () => {
  assert.deepEqual(['de', 'fr', 'it'].map((l) => dateText('2027-01-01', l)), ['1. Januar 2027', '1er janvier 2027', '1° gennaio 2027']);
  assert.deepEqual(['de', 'fr', 'it'].map((l) => dateText('2026-12-23', l)), ['23. Dezember 2026', '23 décembre 2026', '23 dicembre 2026']);
});

test('Tabelle: eine Zeile je Erlass, Balken nach den Zahlen, Stern und Fussnote nur mit noch nicht geltender Fassung', () => {
  const row = (abbr, x = {}) => ({ abbr: { de: abbr, fr: abbr, it: abbr }, sr: '142.20', versions: 10, xml: 5, from: '2020-04-01', to: '2027-01-01', future: [], units: 1234, refs: { de: 100, fr: 100, it: 100 }, ...x });
  const plainChart = libraryChart({ rows: [row('A'), row('B')] }, 'de');
  assert.match(plainChart, /viewBox="0 0 960 134"/);
  assert.match(plainChart, />XML: 04\/2020 – 01\/2027</);
  assert.match(plainChart, />1\u00a0234</);
  assert.doesNotMatch(plainChart, /\*|#9a8452/);

  const one = libraryChart({ rows: [row('A', { future: ['2027-01-01'] }), row('R&D', { xml: 10, refs: { de: 200, fr: 200, it: 200 } })] }, 'de');
  assert.match(one, />XML: 04\/2020 – 01\/2027\*</);
  // 10 Fassungen zu 6 px: 4 geltende mit Wortlaut dunkel, 1 noch nicht geltende golden, Rest hell.
  assert.match(one, /<rect x="200" y="47" width="60" height="22" fill="#e0e0e0"\/>\s*<rect x="200" y="47" width="24" height="22" fill="#161616"\/>\s*<rect x="224" y="47" width="6" height="22" fill="#9a8452"\/>/);
  assert.match(one, />\* inkl\. beschlossener, noch nicht geltender Fassung \(1\. Jan\. 2027\)</);
  assert.match(one, />R&amp;D</);
  assert.match(one, />10 \/ 10 \(100 % XML\)</);
  assert.equal(one.match(/#dc0018/g).length, 1, 'rot nur beim Erlass mit den meisten Verweisen');
  const two = [row('A', { future: ['2027-01-01'] }), row('B', { future: ['2027-01-01', '2027-06-01'] })];
  assert.match(libraryChart({ rows: two }, 'fr'), />\* inclut les versions adoptées pas encore en vigueur \(1er janv\. 2027, 1er juin 2027\)</);
  assert.match(libraryChart({ rows: two }, 'it'), /\(1° gen\. 2027, 1° giu\. 2027\)</);

  // Grosse Zahlen: Der Balken der Fassungen bleibt vor der Spalte «Einheiten», jener der Verweise in der Tabelle.
  const big = libraryChart({ rows: [row('A', { versions: 400, xml: 400, refs: { de: 9000, fr: 9000, it: 9000 } })] }, 'de');
  for (const [, x, w] of big.matchAll(/<rect x="([\d.]+)" y="\d+" width="([\d.]+)"/g)) assert.ok(+x < 700 ? +x + +w <= 540 : +x + +w <= 890, `${x} + ${w}`);
});

test('Werte: jeder Platzhalter hat einen Wert, die Dokumentation nennt den Datenstand der Bibliothek', () => {
  const v = dataValues(LIB);
  assert.deepEqual(Object.keys(v).sort(), [...DATA_NAMES].sort());
  for (const [k, x] of Object.entries(v)) { assert.ok(x, k); assert.doesNotMatch(x, /undefined|NaN|null|\{\{/, k); }
  const doc = read('docs/sr-navigator-dokumentation.html');
  for (const s of ['Datenstand Fedlex: {{DATA_DATE_DE}}', 'État des données Fedlex : {{DATA_DATE_FR}}', 'Stato dei dati Fedlex: {{DATA_DATE_IT}}', '{{COUNT_VERSIONS_DE}} Fassungen · {{COUNT_UNITS_DE}} Einheiten', '{{COUNT_XML_DE}} Fassungen mit XML-Wortlaut']) assert.ok(doc.includes(s), s);
});
