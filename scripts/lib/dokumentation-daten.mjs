// Angaben zum Datenstand für die Produktdokumentation, berechnet aus data/library.json: Datum, Zahl der Fassungen,
// Einheiten und Verweise sowie die Tabelle der eingebetteten Erlasse als SVG. So stimmen sie nach jedem Einbau neuer
// Fassungen, ohne dass jemand die Dokumentation ändert. Ohne installierte Pakete und ohne Netz.
import { stageAt } from '../../src/core/model.js';
import { buildRefIndex, worksFromLibrary } from '../../src/core/refs.js';

const LANGS = ['de', 'fr', 'it'];
/** Platzhalter dieses Moduls, je Sprache einer (_DE, _FR, _IT). So fällt eine feste Zahl auch in nur einer Sprache auf. */
export const DATA_NAMES = ['COUNT_VERSIONS', 'COUNT_XML', 'COUNT_UNITS', 'COUNT_REFS', 'DATA_DATE', 'DATA_MONTH', 'LIBRARY_CHART'].flatMap((n) => LANGS.map((l) => `${n}_${l.toUpperCase()}`));

const MONTHS = {
  de: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
  fr: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
  it: ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'],
};
const SHORT = {
  de: ['Jan.', 'Feb.', 'März', 'April', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'],
  fr: ['janv.', 'févr.', 'mars', 'avril', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'],
  it: ['gen.', 'feb.', 'mar.', 'apr.', 'mag.', 'giu.', 'lug.', 'ago.', 'set.', 'ott.', 'nov.', 'dic.'],
};
const FIRST = { de: '1.', fr: '1er', it: '1°' };
/** 2027-01-01 -> «1. Januar 2027», «1er janvier 2027», «1° gennaio 2027»; mit SHORT «1. Jan. 2027» */
export function dateText(iso, lang, months = MONTHS) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d === 1 ? FIRST[lang] : lang === 'de' ? `${d}.` : d} ${months[lang][m - 1]} ${y}`;
}
const monthText = (iso, lang) => { const [y, m] = iso.split('-').map(Number); return `${SHORT[lang][m - 1]} ${y}`; };
const monthNo = (iso) => `${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const num = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Kennzahlen der Bibliothek: { date, rows, versions, xml, units, refs }. date ist das Datum des ältesten Abrufs bei Fedlex.
 * Je Erlass: Fassungen auf Fedlex, davon mit Wortlaut (xml), davon an diesem Datum noch nicht in Kraft (future), Einheiten
 * und Verweise des an diesem Datum geltenden Stands (Zählweise wie data/VALIDATION_REFS.md, «Refs»).
 */
export function libraryFigures(library) {
  const bundles = library.order.map((id) => library.works[id]);
  const date = bundles.map((b) => b.fetched).filter(Boolean).sort()[0] || library.generated;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('data/library.json: Datum des Abrufs fehlt.');
  const works = worksFromLibrary(library);
  const rows = bundles.map((b) => {
    const dates = b.stages.map((s) => s.date).sort();
    const stage = stageAt(b, date);
    return {
      abbr: b.work.abbr, sr: b.work.sr, versions: b.timeline.length, xml: dates.length, from: dates[0], to: dates.at(-1),
      future: dates.filter((d) => d > date), units: Object.keys(b.units).length,
      refs: Object.fromEntries(LANGS.map((l) => [l, stage ? buildRefIndex(b, l, stage, { works }).stats.total : 0])),
    };
  });
  const sum = (f) => rows.reduce((n, r) => n + f(r), 0);
  return { date, rows, versions: sum((r) => r.versions), xml: sum((r) => r.xml), units: sum((r) => r.units), refs: Object.fromEntries(LANGS.map((l) => [l, sum((r) => r.refs[l])])) };
}

const TEXT = {
  de: { label: 'Eingebettete Bibliothek DE', act: 'Erlass (SR)', versions: 'Fassungen auf Fedlex (dunkel = XML-Wortlaut, hell = ohne XML)', units: 'Einheiten', refs: 'Verweise (aktuell)', sr: 'SR', xml: 'XML:', note: ['inkl. beschlossener, noch nicht geltender Fassung', 'inkl. beschlossener, noch nicht geltender Fassungen'] },
  fr: { label: 'Bibliothèque intégrée FR', act: 'Acte (RS)', versions: 'Versions sur Fedlex (foncé = texte XML, clair = sans XML)', units: 'Unités', refs: 'Renvois (en vigueur)', sr: 'RS', xml: 'XML :', note: ['inclut la version adoptée pas encore en vigueur', 'inclut les versions adoptées pas encore en vigueur'] },
  it: { label: 'Biblioteca integrata IT', act: 'Atto (RS)', versions: 'Versioni su Fedlex (scuro = testo XML, chiaro = senza XML)', units: 'Unità', refs: 'Rinvii (in vigore)', sr: 'RS', xml: 'XML:', note: ['inclusa la versione adottata non ancora in vigore', 'incluse le versioni adottate non ancora in vigore'] },
};
const ROW = 48; // Höhe einer Zeile

/** Tabelle der eingebetteten Erlasse: eine Zeile je Erlass, Balken für Fassungen und Verweise. */
export function libraryChart({ rows }, lang) {
  const T = TEXT[lang];
  const text = (x, y, size, s, { mono = false, bold = false, fill = '#161616', end = false } = {}) =>
    `<text x="${x}" y="${y}"${end ? ' text-anchor="end"' : ''} font-family="IBM Plex ${mono ? 'Mono, monospace' : 'Sans, sans-serif'}" font-size="${size}"${bold ? ' font-weight="600"' : ''} fill="${fill}">${esc(s)}</text>`;
  const rect = (x, y, w, h, fill) => (w > 0 ? [`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`] : []);
  const round = (n) => Math.round(n * 10) / 10;
  // Balken: 6 px je Fassung und 145 px je 1021 Verweise; bei grösseren Zahlen verkleinert, damit die Beschriftung Platz hat.
  const perVersion = Math.min(6, 340 / Math.max(...rows.map((r) => r.versions)));
  const most = Math.max(...rows.map((r) => r.refs[lang]));
  const perRef = Math.min(145 / 1021, 155 / most);
  const srX = Math.max(62, 20 + 8 * Math.max(...rows.map((r) => r.abbr[lang].length)));
  const height = 38 + ROW * rows.length;
  const out = [
    `<svg class="lang-${lang}" viewBox="0 0 960 ${height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${T.label}">`,
    ...[[16, T.act], [200, T.versions], [640, T.units], [735, T.refs]].map(([x, s]) => text(x, 22, 12, s, { bold: true })),
    '<line x1="16" y1="32" x2="944" y2="32" stroke="#161616" stroke-width="1"/>',
  ];
  rows.forEach((r, i) => {
    const y = ROW * i;
    const all = round(r.versions * perVersion), now = round((r.xml - r.future.length) * perVersion), refs = Math.max(2, round(r.refs[lang] * perRef));
    if (i) out.push(`<line x1="16" y1="${y + 38}" x2="944" y2="${y + 38}" stroke="#e0e0e0"/>`);
    out.push(
      text(16, y + 60, 13, r.abbr[lang], { bold: true }), text(srX, y + 60, 11.5, `${T.sr} ${r.sr}`, { mono: true, fill: '#6f6f6f' }),
      text(16, y + 76, 10.5, r.xml ? `${T.xml} ${monthNo(r.from)} – ${monthNo(r.to)}${r.future.length ? '*' : ''}` : `${T.xml} –`, { fill: '#6f6f6f' }),
      ...rect(200, y + 47, all, 22, '#e0e0e0'), ...rect(200, y + 47, now, 22, '#161616'), ...rect(round(200 + now), y + 47, round(r.future.length * perVersion), 22, '#9a8452'),
      text(round(210 + all), y + 62, 11.5, `${r.xml} / ${r.versions}${r.xml === r.versions ? ' (100 % XML)' : ''}`, { mono: true }),
      text(640, y + 62, 12, num(r.units), { mono: true }),
      ...rect(735, y + 49, refs, 18, r.refs[lang] === most ? '#dc0018' : '#525252'), text(round(743 + refs), y + 62, 11.5, num(r.refs[lang]), { mono: true, bold: true }),
    );
  });
  const future = [...new Set(rows.flatMap((r) => r.future))].sort();
  if (future.length) out.push(text(944, height - 6, 10.5, `* ${T.note[future.length > 1 ? 1 : 0]} (${future.map((d) => dateText(d, lang, SHORT)).join(', ')})`, { end: true, fill: '#54431a' }));
  return out.join('\n            ') + '\n          </svg>';
}

/** Werte der Platzhalter aus DATA_NAMES. */
export function dataValues(library) {
  const f = libraryFigures(library);
  const per = (name, fn) => LANGS.map((l) => [`${name}_${l.toUpperCase()}`, fn(l)]);
  return Object.fromEntries([
    ...per('COUNT_VERSIONS', () => num(f.versions)), ...per('COUNT_XML', () => num(f.xml)), ...per('COUNT_UNITS', () => num(f.units)), ...per('COUNT_REFS', (l) => num(f.refs[l])),
    ...per('DATA_DATE', (l) => dateText(f.date, l)), ...per('DATA_MONTH', (l) => monthText(f.date, l)), ...per('LIBRARY_CHART', (l) => libraryChart(f, l)),
  ]);
}
