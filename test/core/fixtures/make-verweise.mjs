// Erzeugt den eingefrorenen Auszug für die Verweistests (test/core/refs.test.mjs): test/core/fixtures/verweise.json.
// Aufruf: node test/core/fixtures/make-verweise.mjs   (nur nötig, wenn ein Test eine weitere Bestimmung braucht)
//
// Warum eingefroren: Fedlex berichtigt auch den Wortlaut bestehender Stände. Ein Test, der einen genauen Wortlaut
// erwartet, scheiterte sonst am nächsten Einbau, obwohl der Code stimmt.
// Der Wortlaut stammt unverändert aus data/library.json am Commit QUELLE, nie von Hand. Weil der Commit fest ist,
// ergibt jeder Lauf dieselbe Datei. Neue Bestimmung: unten in AUSZUG ergänzen. Kommt der Fall erst in einem neueren
// Datenstand vor, QUELLE anpassen und jeden Test prüfen, der danach scheitert.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const QUELLE = 'a5389f119b03db6d0641a871487547e98325aa41'; // SR-Navigator 1.3.1, Daten vom 18. November 2026

// staende: Stände, die ein Test abfragt oder an denen ein Verweis aus einem anderen Erlass ankommt
// quellen: Bestimmungen, deren Verweise ein Test prüft
// ziele:   Bestimmungen, auf die diese Verweise zeigen (sonst gälten sie als fehlend)
// lernen:  Bestimmungen, die eine Bezeichnung einführen, die in den Quellen ohne Fussnote vorkommt
const AUSZUG = {
  'cc-2007-758': { // AIG
    staende: ['20200401', '20260612', '20261101'],
    quellen: ['art_5', 'art_7', 'art_9_c', 'art_18', 'art_25', 'art_64_a', 'art_65', 'art_75', 'art_87', 'art_95', 'art_110_f', 'art_126_b', 'annex_1'],
    ziele: ['art_9', 'art_11', 'art_20', 'art_21', 'art_21_a', 'art_22', 'art_23', 'art_24', 'art_31', 'art_59_c', 'art_62', 'art_63', 'art_64', 'art_64_c', 'art_68', 'art_69', 'art_74', 'art_76', 'art_76_a', 'art_77', 'art_78', 'art_83', 'art_92', 'art_92_a', 'art_93', 'art_94', 'art_108_c', 'art_109_c', 'art_120_d', 'art_122_a', 'art_122_c'],
  },
  'cc-2007-759': { staende: ['20261001'], quellen: ['art_4'] }, // VZAE
  'cc-2018-493': { // VEV
    staende: ['20210101', '20261001'],
    quellen: ['art_12', 'art_31', 'art_34', 'art_34_b'],
    ziele: ['art_13', 'art_14', 'art_15', 'art_16', 'art_17', 'art_18', 'art_19'],
    lernen: ['art_1'], // Visakodex
  },
  'cc-1999-358': { // AsylG
    staende: ['20260612'],
    quellen: ['art_63'],
    ziele: ['art_22', 'art_26', 'art_26_b', 'art_37', 'art_88', 'art_89', 'art_92', 'art_93'],
  },
  'cc-2021-734': { staende: ['20261001'], quellen: ['art_9'], ziele: ['annex_2'] }, // EESV
};

const root = fileURLToPath(new URL('../../..', import.meta.url));
const lib = JSON.parse(execFileSync('git', ['show', `${QUELLE}:data/library.json`], { cwd: root, encoding: 'utf8', maxBuffer: 2 ** 28 }));

function auszug(id, { staende, quellen, ziele = [], lernen = [] }) {
  const ds = lib.works[id];
  const order = new Map(ds.stages.map((s) => [s.id, s.order]));
  for (const s of staende) if (!order.has(s)) throw new Error(`${id}: Stand ${s} fehlt`);
  const ids = new Set([...quellen, ...ziele, ...lernen]);
  for (const u of ids) if (!ds.units[u]) throw new Error(`${id}: ${u} fehlt`);
  const units = {};
  for (const [u, unit] of Object.entries(ds.units)) {
    if (!ids.has(u)) continue;
    // je Sprache nur die Fassungen, die an einem der Stände gelten
    const versions = Object.fromEntries(Object.entries(unit.versions).map(([lang, vs]) => {
      const gelten = new Set(staende.map((s) => vs.filter((v) => order.get(v.stage) <= order.get(s)).at(-1)));
      return [lang, vs.filter((v) => gelten.has(v))];
    }));
    units[u] = { ...unit, versions };
  }
  // Die Fassungen tragen den Stand ihres Beginns; diese Stände bleiben darum ebenfalls in der Liste.
  const used = new Set([...staende, ...Object.values(units).flatMap((u) => Object.values(u.versions).flat().map((v) => v.stage))]);
  const stages = ds.stages.filter((s) => used.has(s.id)).map((s) => ({ id: s.id, date: s.date, order: s.order }));
  const toc = ds.toc.filter((e) => ids.has(e.id));
  return { work: ds.work, langs: ds.langs, stages, toc, units };
}

// eine Zeile je Bestimmung: klein, und ein Vergleich zweier Fassungen der Datei zeigt, welche Bestimmung sich ändert
const zeilen = (obj) => Object.entries(obj).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n');
const werke = Object.fromEntries(lib.order.map((id) => [id, auszug(id, AUSZUG[id])]));
const json = `{"quelle":${JSON.stringify(`data/library.json am Commit ${QUELLE}`)},"order":${JSON.stringify(lib.order)},"works":{\n${
  lib.order.map((id) => { const { units, ...kopf } = werke[id]; return `${JSON.stringify(id)}:{\n${zeilen(kopf)},\n"units":{\n${zeilen(units)}\n}}`; }).join(',\n')}\n}}\n`;
JSON.parse(json);
writeFileSync(fileURLToPath(new URL('./verweise.json', import.meta.url)), json);
console.log(`test/core/fixtures/verweise.json: ${(Buffer.byteLength(json) / 1024).toFixed(0)} KB, ${lib.order.map((id) => `${id} ${Object.keys(werke[id].units).length}`).join(', ')} Bestimmungen`);
