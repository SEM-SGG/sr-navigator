// Einheitstests: Suche nach Fundstellen und mehreren Wörtern, Text für die Zwischenablage (SPEC §21). Eigener kleiner Erlass,
// damit neue Fassungen auf Fedlex die Erwartungen nicht verändern.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Data } from '../../src/app/data.js';
import { parseRef, splitWork, resolveKey, search } from '../../src/app/lib/search.js';
import { provisionText, blocksOf } from '../../src/app/lib/copy.js';
import { releaseInfo, shareBase } from '../../src/app/lib/release.js';
import { registerStrings } from '../../src/app/lib/i18n.js';
import de from '../../src/app/i18n/de.js';
import fr from '../../src/app/i18n/fr.js';
import it from '../../src/app/i18n/it.js';

registerStrings('de', de);
registerStrings('fr', fr);
registerStrings('it', it);

const O = 'oc/2000/1';
const b = (k, l, t, more) => ({ k, d: k.split('.').length - 1, l, t, o: O, ...more });
const BLOCKS = [
  b('p1', '1', ' Wer einreisen will, braucht:'),
  b('p1.a', 'a.', 'ein gültiges Ausweispapier;'),
  b('p1.abis', 'a<sup>bis</sup>.', 'ein Visum nach Artikel 6<i>a</i><sup>bis</sup>;'),
  b('p1.b', 'b.', 'genügend Mittel:'),
  b('p1.b.n1', '1.', 'Bargeld,'),
  b('p1.b.n2', '2.', 'Garantie.'),
  b('p1bis', '1<sup>bis</sup>', 'An der Grenze gilt ein <i>Visum</i> der Schweiz &amp; der EU.'),
  b('p2', '2', 'Der Bundesrat regelt die Kontrolle an der Grenze.'),
];
const FR = [b('p1', '1', 'Quiconque veut entrer doit avoir:'), b('p1.a', 'a.', 'une pièce valable.')];
const bundle = {
  schema: 2, langs: ['de', 'fr'], toc: [], acts: [], timeline: [],
  work: { id: 'cc-2000-1', sr: '142.20', abbr: { de: 'AIG', fr: 'LEI', it: 'LStrI' }, base: O },
  stages: [{ id: '20200101', date: '2020-01-01', acts: [], gap: 0 }, { id: '20300101', date: '2030-01-01', acts: [], gap: 0 }],
  units: {
    art_5: { id: 'art_5', type: 'article', num: '5', versions: { de: [{ stage: '20200101', label: 'Art. 5', title: 'Einreise', blocks: BLOCKS }], fr: [{ stage: '20200101', label: 'Art. 5', title: 'Entrée', blocks: FR }] } },
    art_6: { id: 'art_6', type: 'article', num: '6', versions: { de: [{ stage: '20200101', label: 'Art. 6', title: 'Gebühr', blocks: [b('p.a', 'a.', 'Visum;'), b('p.b', 'b.', 'Kontrolle an der Grenze.')] }] } },
    annex_1: { id: 'annex_1', type: 'annex', num: '1', versions: { de: [{ stage: '20200101', label: 'Anhang 1', title: '', blocks: [
      b('n2', '2', 'Tarif'), b('n2.n1', '2.1', 'Ansätze'),
      b('t1', '', 'Zone A 1', { ty: 'table', html: '<table><tr><th>Zone</th><th>Franken</th></tr><tr><td>A<sup>1</sup></td><td>10 &amp; mehr</td></tr></table>' }),
      b('g1', '', '', { ty: 'img' }),
    ] }] } },
  },
};
const data = new Data(bundle, { today: '2026-01-01' });
const S = '20200101';

test('Fundstellen: Absatz, Buchstabe und Ziffer in der Schreibweise DE, FR und IT', () => {
  const full = { type: 'article', num: '5', par: '1', let: 'a', n: '2' };
  for (const q of ['Art. 5 Abs. 1 Bst. a Ziff. 2', 'art. 5, al. 1, let. a, ch. 2', 'art. 5 cpv. 1 lett. a n. 2', 'Artikel 5 Absatz 1 Buchstabe a Ziffer 2', '5 abs 1 bst a ziff 2']) assert.deepEqual(parseRef(q), full, q);
  assert.deepEqual(parseRef('Art. 5 Abs. 1bis Bst. a bis'), { type: 'article', num: '5', par: '1bis', let: 'abis' });
  assert.deepEqual(parseRef('Art. 5 (1)'), { type: 'article', num: '5', par: '1' });
  assert.deepEqual(parseRef('Art. 120d Bst. f'), { type: 'article', num: '120d', par: null, let: 'f' });
  assert.deepEqual(parseRef('art. 3 n. 2'), { type: 'article', num: '3', par: null, n: '2' });
  assert.deepEqual(parseRef('Anhang 1 Ziff. 2.1'), { type: 'annex', num: '1', n: '2.1' });
  assert.deepEqual(parseRef('allegato II'), { type: 'annex', num: 'II' });
});

test('Fundstellen: Nummern mit Zusatz, «ff.» und Text, der keine Fundstelle ist', () => {
  const num = (q) => { const r = parseRef(q); return r && r.num; };
  assert.equal(num('64c'), '64c');
  assert.equal(num('8 bis'), '8bis');
  assert.equal(num('108dquinquies'), '108dquinquies');
  assert.equal(num('5abs.1'), '5');
  assert.equal(num('Art. 64 ff.'), '64');
  assert.equal(num('art. 64 segg.'), '64');
  for (const q of ['90 Tage', 'Einreise', 'Anhang', 'Art.', 'Visum Grenze', '5 Personen', 'Artikel über Visum', 'Art. 5 Abs.']) assert.equal(parseRef(q), null, q);
});

test('Erlass in der Fundstelle: Kürzel in jeder Sprache und SR-Nummer', () => {
  const works = [{ id: 'aig', sr: '142.20', abbr: { de: 'AIG', fr: 'LEI', it: 'LStrI' } }, { id: 'vzae', sr: '142.201', abbr: { de: 'VZAE', fr: 'OASA', it: 'OASA' } }];
  assert.deepEqual(splitWork('Art. 5 Abs. 1 AIG', works), { work: 'aig', rest: 'Art. 5 Abs. 1' });
  assert.deepEqual(splitWork('art. 5, al. 1, LEI', works), { work: 'aig', rest: 'art. 5, al. 1' });
  assert.deepEqual(splitWork('vzae 12', works), { work: 'vzae', rest: '12' });
  assert.deepEqual(splitWork('SR 142.201 Art. 5', works), { work: 'vzae', rest: 'Art. 5' });
  // Ohne Fundstelle bleibt das Kürzel ein Suchwort
  assert.deepEqual(splitWork('Verfahren AIG', works), { work: null, rest: 'Verfahren AIG' });
  assert.deepEqual(splitWork('AIG', works), { work: null, rest: 'AIG' });
});

test('Fundstelle im Erlass: genaue Unterteilung, sonst nächsthöhere Ebene mit Hinweis', () => {
  const first = (q) => search(data, q, 'de', S).refs[0];
  assert.deepEqual(first('Art. 5 Abs. 1 Bst. a'), { unit: 'art_5', key: 'p1.a', partial: false });
  assert.deepEqual(first('Art. 5 Abs. 1 Bst. abis'), { unit: 'art_5', key: 'p1.abis', partial: false });
  assert.deepEqual(first('Art. 5 Abs. 1bis'), { unit: 'art_5', key: 'p1bis', partial: false });
  assert.deepEqual(first('Art. 5 Abs. 1 Bst. b Ziff. 2'), { unit: 'art_5', key: 'p1.b.n2', partial: false });
  assert.deepEqual(first('Art. 6 Bst. b'), { unit: 'art_6', key: 'p.b', partial: false });
  assert.deepEqual(first('Anhang 1 Ziff. 2.1'), { unit: 'annex_1', key: 'n2.n1', partial: false });
  assert.deepEqual(first('Art. 5 Abs. 1 Bst. z'), { unit: 'art_5', key: 'p1', partial: true });
  assert.deepEqual(first('Art. 5 Abs. 9'), { unit: 'art_5', key: null, partial: true });
  assert.deepEqual(first('Art. 5'), { unit: 'art_5', key: null, partial: false });
  assert.deepEqual(resolveKey(null, { par: '1' }), { key: null, partial: false });
});

test('Volltext: Wortfolge zuerst, dann alle Wörter in der Bestimmung, dann in der Einheit', () => {
  const at = (q) => search(data, q, 'de', S).hits.map((h) => `${h.unit}/${h.key}`);
  assert.deepEqual(at('Visum Grenze'), ['art_5/p1bis', 'art_6/null']);
  assert.deepEqual(at('der Grenze'), ['art_5/p1bis', 'art_5/p2', 'art_6/p.b']);
  assert.deepEqual(at('Grenze der'), ['art_5/p1bis', 'art_5/p2', 'art_6/p.b']);
  assert.deepEqual(at('«Grenze der»'), []);
  assert.deepEqual(at('"an der grenze"'), ['art_5/p1bis', 'art_5/p2', 'art_6/p.b']);
  assert.deepEqual(at('Visum Bargeld Pinguin'), []);
  const r = search(data, 'Visum Grenze', 'de', S);
  assert.equal(r.total, 2);
  assert.match(r.hits[0].html, /<mark>Grenze<\/mark>.*<mark>Visum<\/mark>/);
  assert.match(r.hits[0].html, /&amp;/);
});

test('Kopieren: Absatz mit Unterteilungen, Zitat und Quelle, ohne Auszeichnung', () => {
  assert.equal(provisionText(data, 'art_5', 'p1', 'de', S), [
    'Art. 5 Abs. 1 AIG', '1 Wer einreisen will, braucht:', 'a. ein gültiges Ausweispapier;', 'abis. ein Visum nach Artikel 6abis;', 'b. genügend Mittel:', '1. Bargeld,', '2. Garantie.',
    'Quelle: Fedlex, SR 142.20, Stand 1. Januar 2020.',
  ].join('\n'));
  assert.deepEqual(blocksOf(BLOCKS && { blocks: BLOCKS }, 'p1').map((x) => x.k), ['p1', 'p1.a', 'p1.abis', 'p1.b', 'p1.b.n1', 'p1.b.n2']); // ohne Abs. 1bis
  assert.equal(provisionText(data, 'art_5', 'p1.z', 'de', S), null);
});

test('Kopieren: Sprache des Rechtstexts, ganze Einheit mit Titel, künftige Fassung gekennzeichnet', () => {
  assert.equal(provisionText(data, 'art_5', null, 'fr', S), 'art. 5, LEI\nEntrée\n1 Quiconque veut entrer doit avoir:\na. une pièce valable.\nSource: Fedlex, RS 142.20, état au 1er janvier 2020.');
  assert.match(provisionText(data, 'art_5', 'p2', 'de', '20300101'), /Stand 1\. Januar 2030\. Beschlossen, noch nicht in Kraft: Fassung vom 1\. Januar 2030\.$/);
});

test('Kopieren: Tabelle mit Tabulatoren, Fussnotenziffer hochgestellt, Abbildung als Hinweis', () => {
  const s = provisionText(data, 'annex_1', null, 'de', S).split('\n');
  assert.ok(s.includes('Zone\tFranken'));
  assert.ok(s.includes('A¹\t10 & mehr'));
  assert.ok(s.includes('[Abbildung nicht eingebettet]'));
});

test('Link: führt immer zum Navigator auf der Projektseite', () => {
  const meta = { release: { siteUrl: 'https://sem-sgg.github.io/sr-navigator/' } };
  const base = (href, m = meta) => shareBase(releaseInfo(m, href), href);
  assert.equal(base('file:///Users/x/sr-navigator.html#/lesen?w=a'), 'https://sem-sgg.github.io/sr-navigator/app/');
  assert.equal(base('https://sem-sgg.github.io/sr-navigator/app/#/info'), 'https://sem-sgg.github.io/sr-navigator/app/');
  assert.equal(base('file:///x.html#/info', {}), 'file:///x.html');
});
