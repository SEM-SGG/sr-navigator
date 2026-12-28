// Suche: Fundstellen ("8", "Art. 8a Abs. 2 Bst. b", "art. 5, al. 1, let. a, LEI", "Anhang V") und Volltext mit mehreren Wörtern.
import { fold, escapeHtml } from './format.js';
import { parseKey } from './cite.js';

// Lateinische Zusätze bleiben Teil der Nummer ("26bis", "108dquinquies"), wie in der SR.
const LATIN = '(?:bis|ter|quater|quinquies|sexies|septies|octies|novies|nonies|decies)';
// Der Buchstabe gehört zur Nummer ("8a", "108dbis"), ausser er beginnt ein Gliederungswort ("5 abs. 1", "5 n. 2").
const RE_ART = new RegExp(`^(?:art(?:ikel|icle|icolo|\\.)?\\s*)?(\\d{1,3})\\s*((?!n\\s*\\d)(?:[a-z](?![a-z.])|[a-z](?=\\s*${LATIN}(?![a-z]))))?\\s*(${LATIN}(?![a-z]))?\\s*`);
const RE_ANNEX = /^(?:anhang|annexe?|allegato|anx\.?)\s*([ivxlc]+(?![a-z])|\d+)\s*/;
const RE_SUB = [
  ['par', new RegExp(`^(?:(?:absatz|abs|alinea|al|capoverso|cpv)\\.?\\s*|\\(\\s*)(\\d+[a-z]?(?![a-z])\\s*(?:${LATIN})?|\\d+\\s*(?:${LATIN})?)(?![a-z0-9])\\s*\\)?\\s*`)],
  ['let', new RegExp(`^(?:buchstabe|bst|lit|lettera|lettre|lett|let)\\.?\\s*([a-z]\\s*${LATIN}|[a-z])(?![a-z0-9])\\s*`)],
  ['num', new RegExp(`^(?:ziffer|ziff|chiffre|ch|numero|num|n)\\.?\\s*(\\d+(?:\\.\\d+)*\\s*(?:${LATIN})?)(?![a-z0-9])\\s*`)],
];
// «ff.», «f.», «ss», «segg.»: Die Suche führt zur ersten genannten Einheit.
const RE_FOLLOWING = /\s(?:ff\.?|f\.|ss\.?|s\.|segg?\.?)$/;
const tight = (s) => s.replace(/\s+/g, '');

/** Fundstelle lesen: { type, num, par, let?, n? } oder null. */
export function parseRef(q) {
  let s = fold(q).replace(/[,;]/g, ' ').replace(/\s+/g, ' ').trim().replace(RE_FOLLOWING, '');
  const out = {};
  let m = RE_ART.exec(s);
  if (m) Object.assign(out, { type: 'article', num: m[1] + (m[2] || '') + (m[3] || ''), par: null });
  else if ((m = RE_ANNEX.exec(s))) Object.assign(out, { type: 'annex', num: /^\d+$/.test(m[1]) ? m[1] : m[1].toUpperCase() });
  else return null;
  s = s.slice(m[0].length);
  for (const [name, re] of RE_SUB) {
    m = re.exec(s);
    if (!m) continue;
    out[name === 'num' ? 'n' : name] = tight(m[1]);
    s = s.slice(m[0].length);
  }
  return s ? null : out;
}

/**
 * Erlass aus einer Fundstelle lösen: «Art. 5 VEV», «AsylG 3», «SR 142.20 Art. 5».
 * works: [{ id, sr, abbr: { de, fr, it } }]. Liefert { work, rest }; work ist null, wenn kein Erlass genannt ist
 * oder der Rest keine Fundstelle ist (dann bleibt das Kürzel ein Suchwort).
 */
export function splitWork(q, works) {
  const text = String(q || '').replace(/\s+/g, ' ').trim();
  const f = fold(text);
  if (f.length === text.length) {
    for (const w of works || []) {
      const names = Object.values(w.abbr || {}).filter(Boolean).map(fold);
      if (w.sr) names.push(`sr ${w.sr}`, `rs ${w.sr}`, w.sr);
      for (const n of names) {
        let rest = null;
        if (f.endsWith(n) && /[\s,]$/.test(f.slice(0, -n.length))) rest = text.slice(0, -n.length);
        else if (f.startsWith(n) && /^[\s,]/.test(f.slice(n.length))) rest = text.slice(n.length);
        if (rest === null) continue;
        rest = rest.replace(/^[\s,]+|[\s,]+$/g, '');
        if (parseRef(rest)) return { work: w.id, rest };
      }
    }
  }
  return { work: null, rest: text };
}

/** Gliederung eines Blockschlüssels ohne Zwischentitel und weitere Textteile: [["par","1"],["let","a"]] */
function keyPath(key) {
  const out = [];
  for (const g of parseKey(key)) {
    if (g.type === 'para0') continue;
    if (!['par', 'let', 'num'].includes(g.type)) return null;
    const last = out[out.length - 1];
    if (g.type === 'num' && last && last[0] === 'num') last[1] += '.' + g.v;
    else out.push([g.type, String(g.v)]);
  }
  return out;
}
const pathStr = (p) => p.map((x) => x.join(':')).join('/');

/**
 * Blockschlüssel zu einer Fundstelle in einer Version. partial: true, wenn es die genannte Unterteilung dort nicht gibt;
 * key ist dann die nächsthöhere vorhandene Ebene (null = ganze Einheit).
 */
export function resolveKey(version, ref) {
  const want = [['par', ref.par], ['let', ref.let], ['num', ref.n]].filter((x) => x[1]);
  if (!want.length || !version || version.repealed) return { key: null, partial: false };
  const keys = [];
  for (const b of version.blocks || []) { const p = keyPath(b.k); if (p && p.length) keys.push({ k: b.k, s: pathStr(p) }); }
  for (let n = want.length; n > 0; n--) {
    const hit = keys.find((x) => x.s === pathStr(want.slice(0, n)));
    if (hit) return { key: hit.k, partial: n < want.length };
  }
  return { key: null, partial: true };
}

/** Suchwörter: «…» oder "…" sucht die genaue Wortfolge, sonst müssen alle Wörter in derselben Bestimmung oder Einheit stehen. */
export function parseTerms(q) {
  const f = fold(q).replace(/\s+/g, ' ').trim();
  const m = /^["«„“”](.+?)["»“”]$/.exec(f);
  if (m && m[1].trim().length > 1) return { phrase: m[1].trim(), words: [m[1].trim()] };
  const words = [...new Set(f.split(/[\s,;]+/).filter((w) => w.length > 1))];
  return { phrase: f, words };
}

/** Auszug mit hervorgehobenen Suchwörtern; weit auseinanderliegende Fundstellen als getrennte Teile. */
function snippet(raw, terms) {
  let folded = '';
  const map = [];
  for (let i = 0; i < raw.length; i++) {
    const f = fold(raw[i]);
    for (let j = 0; j < f.length; j++) { folded += f[j]; map.push(i); }
  }
  const marks = [];
  for (const w of terms) {
    const at = folded.indexOf(w);
    if (at >= 0) marks.push([map[at], map[Math.min(at + w.length - 1, map.length - 1)] + 1]);
  }
  if (!marks.length) return escapeHtml(raw.slice(0, 140));
  marks.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const before = marks.length > 1 ? 30 : 60, after = marks.length > 1 ? 50 : 80;
  const parts = [];
  for (const [s, e] of marks) {
    const last = parts[parts.length - 1];
    // Auszug an Wortgrenzen beginnen und enden lassen
    let from = Math.max(0, s - before), to = Math.min(raw.length, e + after);
    while (from > 0 && from < s && /\S/.test(raw[from - 1])) from++;
    while (to < raw.length && to > e && /\S/.test(raw[to])) to--;
    if (last && from <= last.to) {
      last.to = Math.max(last.to, to);
      if (s >= last.marks[last.marks.length - 1][1]) last.marks.push([s, e]);
    } else parts.push({ from, to, marks: [[s, e]] });
  }
  let out = parts[0].from > 0 ? '… ' : '';
  parts.forEach((p, i) => {
    if (i) out += ' … ';
    let pos = p.from;
    for (const [s, e] of p.marks) { out += `${escapeHtml(raw.slice(pos, s))}<mark>${escapeHtml(raw.slice(s, e))}</mark>`; pos = e; }
    out += escapeHtml(raw.slice(pos, p.to));
  });
  return out + (parts[parts.length - 1].to < raw.length ? ' …' : '');
}

export function search(data, q, lang, stageId, limit = 150) {
  const out = { refs: [], hits: [], total: 0 };
  const query = (q || '').trim();
  if (!query) return out;
  const ref = parseRef(query);
  if (ref) {
    for (const id of data.unitOrder) {
      const m = data.unitMeta(id);
      if (m.type === ref.type && String(m.num).toLowerCase() === ref.num.toLowerCase()) out.refs.push({ unit: id, ...resolveKey(data.version(id, lang, stageId), ref) });
    }
  }
  const { phrase, words } = parseTerms(query);
  if (!words.length && !ref) return out;
  if (ref && out.refs.length) return out; // Fundstelle gefunden: keine Volltexttreffer
  if (ref && /^\d/.test(phrase) && phrase.length <= 4) return out; // reine Nummer: keine Volltexttreffer
  // Genaue Wortfolge zuerst, danach Bestimmungen, in denen alle Wörter vorkommen, je in der Reihenfolge des Erlasses
  const exact = [], all = [];
  for (const e of data.searchIndex(lang, stageId)) {
    if (e.text.includes(phrase)) exact.push([e, [phrase]]);
    else if (words.length > 1 && words.every((w) => e.text.includes(w))) all.push([e, words]);
  }
  const list = [...exact, ...all];
  // Zuletzt Einheiten, in denen die Wörter auf mehrere Bestimmungen verteilt sind («Visum» in Abs. 1, «Grenze» in Abs. 3)
  if (words.length > 1) {
    const seen = new Set(list.map(([e]) => e.unit));
    const first = new Map(); // Einheit → je Wort der erste Text, der es enthält
    for (const e of data.searchIndex(lang, stageId)) {
      if (seen.has(e.unit)) continue;
      if (!first.has(e.unit)) first.set(e.unit, new Map());
      const m = first.get(e.unit);
      for (const w of words) if (!m.has(w) && e.text.includes(w)) m.set(w, e.raw);
    }
    for (const [unit, m] of first) if (m.size === words.length) list.push([{ unit, key: null, raw: [...new Set(m.values())].join(' … ') }, words]);
  }
  out.total = list.length;
  out.hits = list.slice(0, limit).map(([e, terms]) => ({ unit: e.unit, key: e.key, html: snippet(e.raw, terms) }));
  return out;
}
