// Tests für src/core/fedlex.js. Netztest mit SR_NO_NET=1 abschaltbar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DOMParser } from 'linkedom';
import { sparqlString, searchWorks, loadWork, checkUpdates, updateWork, workPath, ENDPOINT, normalizeImpacts } from '../../src/core/fedlex.js';
import { buildFromRaw, fetchedDate } from '../../scripts/build-data.mjs';
import { rawFetch } from '../../scripts/lib/rawfetch.mjs';
import { tokenize, sourceText, stripHtml } from '../../scripts/lib/wordcheck.mjs';
import { getVersion, tocAt } from '../../src/core/model.js';
import { checkFedlexXml } from '../../src/core/parser.js';
import { FIXTURES, SOURCES, rohtext } from './rohdaten.mjs';

const NET = process.env.SR_NO_NET !== '1';

/** Wörter eines Stands in der Reihenfolge der Gliederung, zum Vergleich mit dem Quelltext (ohne Fussnoten). */
function wortfolge(b, stage, lang) {
  const seq = [];
  for (const e of tocAt(b, stage, lang)) {
    if (!e.unit) { seq.push(e.label, e.text, e.sub || ''); continue; }
    const v = getVersion(b, e.id, lang, stage);
    seq.push(v.label, v.title, ...v.blocks.flatMap((x) => [x.l, x.t]));
  }
  return tokenize(seq.map(stripHtml).join(' '));
}

test('SPARQL-Literale werden maskiert', () => {
  assert.equal(sparqlString('a"b'), '"a\\"b"');
  assert.equal(sparqlString('x\\y'), '"x\\\\y"');
  assert.equal(sparqlString("l'a\n"), '"l\\\'a\\n"');
  assert.equal(sparqlString('\u0001'), '"\\u0001"');
  assert.throws(() => workPath('cc/2007/758> } DROP'), /Ungültige/);
  assert.equal(workPath('cc-2007-758'), 'cc/2007/758');
});

test('Suche: Nutzereingabe verändert die Abfrage nicht', async () => {
  const bodies = [];
  const fake = async (url, init) => { bodies.push(decodeURIComponent(init.body.slice(6))); return { ok: true, status: 200, json: async () => ({ results: { bindings: [] } }) }; };
  const evil = '") } } SELECT * WHERE { ?s ?p ?o } #';
  assert.deepEqual(await searchWorks(evil, { fetch: fake }), []);
  assert.ok(bodies.length >= 1);
  for (const q of bodies) {
    assert.ok(q.includes(sparqlString(evil)), 'Literal maskiert');
    const rest = q.split(sparqlString(evil)).join('LIT');
    assert.equal((rest.match(/SELECT/g) || []).length, 1, 'nur eine Abfrage');
    assert.ok(!rest.includes('?s ?p ?o'), 'Eingabe nur im Literal');
  }
});

test('Impact-Ziele werden auf Einheiten abgebildet, Einträge je Sprache zusammengeführt', () => {
  const base = 'https://fedlex.data.admin.ch/eli/';
  const rows = [
    { imp: base + 'oc/2025/346/x/1', target: base + 'cc/2007/758/art_120d', from: base + 'oc/2025/346/annex_', type: 'https://fedlex.data.admin.ch/vocabulary/impact-type/1', date: '2025-06-15' },
    { imp: base + 'oc/2006/727/x/1', target: base + 'cc/2007/758/text', from: base + 'oc/2006/727/text', type: 'x/impact-type/2', date: '2005-12-16', lang: 'http://publications.europa.eu/resource/authority/language/DEU', comment: 'Art. 72', 'comment@': 'de', label: 'AS 2006 4745' },
    { imp: base + 'oc/2006/727/x/2', target: base + 'cc/2007/758/text', from: base + 'oc/2006/727/text', type: 'x/impact-type/2', date: '2005-12-16', lang: 'http://publications.europa.eu/resource/authority/language/FRA', comment: 'art. 72', 'comment@': 'fr', label: 'RO 2006 4745' },
  ];
  const r = normalizeImpacts(rows, 'cc/2007/758');
  assert.equal(r.length, 2);
  assert.equal(r.find((x) => x.act === 'oc/2025/346').unit, 'art_120_d');
  const old = r.find((x) => x.act === 'oc/2006/727');
  assert.deepEqual(old.comment, { de: 'Art. 72', fr: 'art. 72' });
  assert.deepEqual(old.label, { de: 'AS 2006 4745', fr: 'RO 2006 4745' });
});

for (const { name, root } of SOURCES) {
  test(`loadWork ergibt dasselbe Bundle wie der Build (EESV, ${name})`, async () => {
    const stats = { sparql: 0, files: 0 }, missing = [];
    const progress = [];
    const b = await loadWork('cc-2021-734', { fetch: rawFetch('cc-2021-734', { stats, missing, root }), DOMParser, today: fetchedDate('cc-2021-734', root), onProgress: (p) => progress.push(p) });
    const { bundle } = await buildFromRaw('cc-2021-734', { root });
    assert.deepEqual(missing, []);
    const files = bundle.stages.length * bundle.langs.length; // je Stand eine Datei je Sprache; folgt neuen Fassungen
    assert.equal(stats.files, files);
    assert.deepEqual(JSON.parse(JSON.stringify(b)), JSON.parse(JSON.stringify(bundle)));
    assert.ok(progress.some((p) => p.phase === 'download' && p.done === files));
    assert.ok(progress.some((p) => p.phase === 'parse'));
  });

  test(`loadWork: Abbruch über signal und Fehler je Datei mit URL (EESV, ${name})`, async () => {
    const ac = new AbortController();
    const inner = rawFetch('cc-2021-734', { root });
    let n = 0;
    const f = async (url, init) => { if (url !== ENDPOINT && ++n === 2) ac.abort(); return inner(url, init); };
    await assert.rejects(loadWork('cc-2021-734', { fetch: f, DOMParser, signal: ac.signal, concurrency: 1 }), (e) => e.name === 'AbortError');
    const broken = async (url, init) => (url !== ENDPOINT && url.includes('20230901/fr') ? { ok: false, status: 404, text: async () => '' } : inner(url, init));
    await assert.rejects(loadWork('cc-2021-734', { fetch: broken, DOMParser }), (e) => e.code === 'download' && e.errors.length === 1 && e.errors[0].url.includes('20230901/fr'));
  });

  test(`checkUpdates und updateWork ohne neue Fassung ändern nichts (EESV, ${name})`, async () => {
    const { bundle } = await buildFromRaw('cc-2021-734', { root });
    const fetch = rawFetch('cc-2021-734', { root });
    const chk = await checkUpdates(bundle, { fetch });
    assert.deepEqual(chk.newVersions, []);
    assert.deepEqual(chk.changedFiles, []);
    const up = await updateWork(bundle, { fetch, DOMParser, today: '2031-05-02' });
    assert.deepEqual(up.added, []);
    assert.deepEqual(up.replaced, []);
    assert.equal(up.bundle.fetched, '2031-05-02'); // sonst gälte beim nächsten Start wieder die eingebettete Fassung
    // eine fehlende Fassung wird erkannt
    const older = { ...bundle, timeline: bundle.timeline.slice(0, -1), stages: bundle.stages.slice(0, -1) };
    const chk2 = await checkUpdates(older, { fetch });
    assert.deepEqual(chk2.newVersions.map((v) => v.date), [bundle.timeline[bundle.timeline.length - 1].date]);
  });

  test(`checkUpdates nennt ersetzte Dateien mit Stand und Sprache, updateWork liefert den neuen Stand (EESV, ${name})`, async () => {
    const { bundle } = await buildFromRaw('cc-2021-734', { root });
    const opts = { fetch: rawFetch('cc-2021-734', { root }), DOMParser, today: fetchedDate('cc-2021-734', root) };
    const plain = (b) => JSON.parse(JSON.stringify(b));
    // Bibliothek mit alten Datei-Adressen: zwei Stände, beim zweiten zwei Sprachen
    const [s1, s2] = bundle.stages;
    const old = plain(bundle);
    const ersetzt = [[0, 'fr'], [1, 'de'], [1, 'it']];
    for (const [i, l] of ersetzt) old.stages[i].source.url[l] = old.stages[i].source.url[l].replace(/\.xml$/, '-alt.xml');
    const chk = await checkUpdates(old, opts);
    assert.deepEqual(chk.newVersions, []);
    assert.deepEqual(chk.changedFiles, ersetzt.map(([i, l]) => ({ stage: bundle.stages[i].id, lang: l, url: bundle.stages[i].source.url[l] })));
    const up = await updateWork(old, opts);
    assert.deepEqual([up.added, up.replaced], [[], [s1.id, s2.id]]);
    assert.deepEqual(plain(up.bundle), plain(bundle));
    // Bibliothek ohne den jüngsten Stand
    const last = bundle.stages.at(-1);
    const up2 = await updateWork({ ...bundle, timeline: bundle.timeline.filter((t) => t.date < last.date), stages: bundle.stages.slice(0, -1) }, opts);
    assert.deepEqual([up2.added, up2.replaced], [[last.id], []]);
    assert.deepEqual(plain(up2.bundle), plain(bundle));
  });
}

/** Defekte Antworten mit HTTP 200 am Platz der Datei 20261001_de.xml der EESV. */
const DEFEKT = {
  abgeschnitten: (xml) => xml.slice(0, Math.floor(xml.length / 2)),
  'HTML-Seite': () => '<!DOCTYPE html><html><head><title>Fedlex</title></head><body><p>Wartungsarbeiten</p></body></html>',
  'falsche Sprache': () => rohtext('cc-2021-734', '20261001_fr'),
  'falsche Fassung': () => rohtext('cc-2021-734', '20230901_de'),
};
/** Attrappe: liefert die Datei 20261001_de.xml die ersten mal-mal defekt, danach richtig; count zählt ihre Abrufe. */
function defekteDatei(change, mal = Infinity) {
  const inner = rawFetch('cc-2021-734', { root: FIXTURES });
  const f = async (url, init) => {
    const r = await inner(url, init);
    if (!url.includes('/20261001/de/xml/') || ++f.count > mal) return r;
    const text = change(await r.text());
    return { ...r, text: async () => text };
  };
  f.count = 0;
  return f;
}

test('loadWork: abgeschnittene Datei, HTML-Seite, falsche Sprache und falsche Fassung scheitern nach drei Versuchen', async () => {
  await Promise.all(Object.entries(DEFEKT).map(async ([name, change]) => {
    const fetch = defekteDatei(change);
    await assert.rejects(loadWork('cc-2021-734', { fetch, DOMParser }), (e) => {
      assert.equal(e.code, 'bad-file', `${name}: ${e.message}`);
      assert.deepEqual(e.errors.map((x) => x.key), ['20261001_de'], name);
      return true;
    }, name);
    assert.equal(fetch.count, 3, name);
  }));
});

test('loadWork: Eine vorübergehend defekte Antwort wird wiederholt, das Ergebnis ist vollständig', async () => {
  const b = await loadWork('cc-2021-734', { fetch: defekteDatei(DEFEKT.abgeschnitten, 1), DOMParser, today: fetchedDate('cc-2021-734', FIXTURES) });
  const { bundle } = await buildFromRaw('cc-2021-734', { root: FIXTURES });
  assert.deepEqual(JSON.parse(JSON.stringify(b)), JSON.parse(JSON.stringify(bundle)));
});

test('checkFedlexXml weist keine echte Datei von Fedlex ab (Testdaten und, falls vorhanden, raw/)', () => {
  let n = 0;
  for (const { root } of SOURCES) for (const id of readdirSync(root).filter((d) => /^cc-/.test(d))) {
    for (const f of readdirSync(join(root, id)).filter((x) => /^\d{8}_(de|fr|it)\.xml$/.test(x))) {
      const q = { lang: f.slice(9, 11), date: `${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6, 8)}` };
      assert.doesNotThrow(() => checkFedlexXml(readFileSync(join(root, id, f), 'utf8'), q), `${id}/${f}`);
      n++;
    }
  }
  assert.ok(n >= 19, `${n} Dateien`);
});

test('checkUpdates: leere oder lückenhafte Antwort ist ein Fehler, eine zurückgezogene künftige Fassung nicht', async () => {
  const { bundle } = await buildFromRaw('cc-2021-734', { root: FIXTURES });
  const dates = bundle.timeline.map((t) => t.date), last = dates.at(-1);
  const inner = rawFetch('cc-2021-734', { root: FIXTURES });
  /** Antwort auf die Abfrage der Fassungen, beschränkt auf die Daten in keep */
  const only = (keep) => async (url, init) => {
    const r = await inner(url, init);
    if (!decodeURIComponent(init.body).includes('jolux:dateApplicability')) return r;
    const j = await r.json();
    return { ...r, json: async () => ({ results: { bindings: j.results.bindings.filter((b) => keep.includes(b.date.value)) } }) };
  };
  const incomplete = (missing) => (e) => { assert.equal(e.code, 'incomplete', e.message); assert.deepEqual(e.dates, missing); return true; };
  const before = '2000-01-01', after = '2099-01-01';
  await assert.rejects(checkUpdates(bundle, { fetch: only([]), today: after }), incomplete(dates));
  await assert.rejects(checkUpdates(bundle, { fetch: only([]), today: before }), incomplete(dates), 'leer ist auch bei nur künftigen Fassungen ein Fehler');
  await assert.rejects(checkUpdates(bundle, { fetch: only(dates.slice(1)), today: after }), incomplete([dates[0]]));
  await assert.rejects(updateWork(bundle, { fetch: only([]), DOMParser, today: after }), incomplete(dates));
  // Die letzte Fassung ist noch nicht in Kraft: Fedlex darf sie zurückziehen oder verschieben. Ab ihrem Datum muss sie erscheinen.
  const eve = new Date(Date.parse(last) - 864e5).toISOString().slice(0, 10);
  const chk = await checkUpdates(bundle, { fetch: only(dates.slice(0, -1)), today: eve });
  assert.deepEqual([chk.newVersions, chk.changedFiles], [[], []]);
  await assert.rejects(checkUpdates(bundle, { fetch: only(dates.slice(0, -1)), today: last }), incomplete([last]));
});

test('Wortlaut: jede Fassung der EESV Wort für Wort wie in der Datei von Fedlex (Testdaten, DE, FR, IT)', async () => {
  const { bundle } = await buildFromRaw('cc-2021-734', { root: FIXTURES });
  for (const { id } of bundle.stages) for (const lang of bundle.langs) {
    assert.deepEqual(wortfolge(bundle, id, lang), tokenize(sourceText(rohtext('cc-2021-734', `${id}_${lang}`)).text), `${id} ${lang}`);
  }
});

test('Echter Abruf gegen Fedlex: Suche und loadWork (GebV-AIG, SR 142.209)', { skip: !NET && 'SR_NO_NET=1', timeout: 120000 }, async () => {
  const hits = await searchWorks('142.209', { fetch });
  const hit = hits.find((h) => h.sr === '142.209' && h.status === 'inForce');
  assert.ok(hit, 'Treffer 142.209');
  assert.ok(hit.xmlVersions > 0);
  const b = await loadWork(hit.id, { fetch, DOMParser });
  assert.equal(b.work.sr, '142.209');
  assert.ok(b.stages.length >= 1);
  const st = b.stages[b.stages.length - 1];
  const xml = await (await fetch(st.source.url.de)).text();
  assert.deepEqual(wortfolge(b, st.id, 'de'), tokenize(sourceText(xml).text), 'Wortlaut des echt geladenen Stands');
  const amb = await searchWorks('142.204', { fetch });
  assert.equal(amb[0].status, 'inForce');
  assert.ok(amb.some((h) => h.status === 'repealed'));
});
