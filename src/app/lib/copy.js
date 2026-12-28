// Text für die Zwischenablage: Wortlaut einer Bestimmung mit Zitat und Quelle, als reiner Text ohne Fussnoten.
import { cite } from './cite.js';
import { fmtDate, plain } from './format.js';
import { t, withUiLang, uiLang, UI_LANGS } from './i18n.js';

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** Inline-HTML als Text. Hochgestellte Ziffern direkt nach einem Zeichen bleiben hochgestellt («A¹»), «1bis» wird normal geschrieben. */
const text = (h) => plain(String(h || '').replace(/([^\s>])<sup>\s*(\d+)\s*<\/sup>/g, (m, c, d) => c + [...d].map((x) => SUP[x]).join('')));

/** Tabelle als Zeilen mit Tabulatoren; Word und Excel lesen sie so ein. */
function tableText(b) {
  const rows = String(b.html || '').match(/<tr[\s>][\s\S]*?<\/tr>/gi);
  if (!rows) return text(b.t);
  return rows.map((r) => (r.match(/<t[dh][\s>][\s\S]*?<\/t[dh]>/gi) || []).map(text).join('\t')).join('\n');
}

/** Blöcke einer Bestimmung samt Unterteilungen (Abs. 1 mit allen Buchstaben); ohne Schlüssel die ganze Einheit. */
export function blocksOf(version, key) {
  if (!version || version.repealed) return [];
  const list = version.blocks || [];
  return key ? list.filter((b) => b.k === key || b.k.startsWith(key + '.')) : list;
}

/**
 * Zitat, Wortlaut und Quelle in der Sprache des Rechtstexts. null, wenn es die Bestimmung in dieser Fassung nicht gibt.
 */
export function provisionText(data, unitId, key, lang, stageId) {
  const version = data.version(unitId, lang, stageId);
  const blocks = blocksOf(version, key);
  if (!blocks.length) return null;
  return withUiLang(UI_LANGS.includes(lang) ? lang : uiLang(), () => {
    const l = uiLang();
    const title = key ? '' : text(version.title);
    const lines = blocks.map((b) => {
      if (b.ty === 'img') return `[${t('blocks.figureMissing')}]`;
      return [text(b.l), b.ty === 'table' ? tableText(b) : text(b.t)].filter(Boolean).join(' ');
    });
    const date = fmtDate(data.stageDate(stageId));
    let source = t('card.source', { sr: data.srLabel(l) || data.id, date });
    if (data.isFuture(stageId)) source += ' ' + t('card.futureStages', { list: date });
    return [cite(data.unitMeta(unitId, l), key, l, data.abbr(l)), title, ...lines, source].filter(Boolean).join('\n');
  });
}

/** In die Zwischenablage schreiben; ohne Zugriff auf die Schnittstelle des Browsers über ein unsichtbares Textfeld. */
export async function writeClipboard(value) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(value); return true; }
  } catch { /* gesperrt: Weg über das Textfeld */ }
  const back = document.activeElement;
  const el = document.createElement('textarea');
  el.value = value;
  el.setAttribute('readonly', '');
  el.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.appendChild(el);
  el.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  el.remove();
  if (back && back.focus) back.focus({ preventScroll: true });
  return ok;
}
