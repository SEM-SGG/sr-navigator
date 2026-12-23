// Liest Version und Text der Release aus CHANGELOG.md. Die Version des Navigators steht nur dort: im obersten Abschnitt,
// Überschrift «## 1.2.1 (18. November 2026)». Bau, Projektseite, Produktdokumentation, Workflows und Tests lesen sie hier.

const HEAD = /^## /;
const headVersion = (line) => line.slice(3).trim().split(/\s+/)[0];
const isVersion = (v) => /^\d+\.\d+\.\d+$/.test(v || '');

/** Text des Abschnitts zur Version, ohne Überschrift; null, wenn der Abschnitt fehlt oder leer ist. */
export function changelogSection(markdown, version) {
  const lines = String(markdown).split(/\r?\n/);
  const start = lines.findIndex((l) => HEAD.test(l) && headVersion(l) === version);
  if (start < 0) return null;
  let end = lines.findIndex((l, i) => i > start && HEAD.test(l));
  if (end < 0) end = lines.length;
  const body = lines.slice(start + 1, end).join('\n').trim();
  return body || null;
}

/** Datum aus der Überschrift des Abschnitts, wie geschrieben; null, wenn keines in Klammern steht. */
export function changelogDate(markdown, version) {
  const m = String(markdown).split(/\r?\n/).find((l) => HEAD.test(l) && headVersion(l) === version);
  const d = m && m.match(/\(([^)]+)\)\s*$/);
  return d ? d[1] : null;
}

const num = (v) => { if (!isVersion(v)) throw new Error(`Version «${v}» hat nicht die Form 1.2.3.`); return v.split('.').map(Number); };
/** Ist die Version a höher als b? */
export function isHigher(a, b) { const x = num(a), y = num(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; }

/**
 * Version des Navigators: der oberste Abschnitt. Endet mit einer Meldung samt Zeile, wenn die Überschrift nicht die Form
 * «## 1.2.3 (2. Dezember 2026)» hat, der Abschnitt leer ist oder weiter unten eine gleiche oder höhere Version steht.
 * So fällt ein Tippfehler oder ein Abschnitt an der falschen Stelle auf, bevor eine Release entsteht.
 */
export function currentVersion(markdown) {
  const heads = String(markdown).split(/\r?\n/).map((text, i) => ({ text, line: i + 1 })).filter((h) => HEAD.test(h.text));
  if (!heads.length) throw new Error('CHANGELOG.md: kein Abschnitt gefunden. Erwartet ist zuoberst eine Überschrift der Form «## 1.2.3 (2. Dezember 2026)».');
  const [top, ...older] = heads;
  const m = /^## (\d+\.\d+\.\d+) \(\d{1,2}\. \p{L}+ \d{4}\)\s*$/u.exec(top.text);
  if (!m) throw new Error(`CHANGELOG.md, Zeile ${top.line}: Die oberste Überschrift «${top.text.trim()}» hat nicht die Form «## 1.2.3 (2. Dezember 2026)».`);
  const version = m[1];
  const above = older.find((h) => isVersion(headVersion(h.text)) && !isHigher(version, headVersion(h.text)));
  if (above) throw new Error(`CHANGELOG.md, Zeile ${top.line}: Die oberste Version ${version} ist nicht höher als ${headVersion(above.text)} in Zeile ${above.line}. Die neue Version steht zuoberst und ist höher als alle früheren.`);
  if (!changelogSection(markdown, version)) throw new Error(`CHANGELOG.md, Zeile ${top.line}: Der Abschnitt «${top.text.trim()}» ist leer. Er wird zum Text der Release und braucht mindestens eine Zeile «- …».`);
  return version;
}
