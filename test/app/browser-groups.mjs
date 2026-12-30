// Gruppen der Browsertests für «CI»: Jede Gruppe läuft in einem eigenen Job (.github/workflows/ci.yml, BROWSER_GROUP).
// Ein Test gehört zur ersten Gruppe, deren Muster auf Dateiname und Titel passt, sonst zu «uebrige». So läuft jeder Test in
// genau einer Gruppe, auch ein neuer. test/release/ci.test.mjs prüft, dass ci.yml alle Gruppen startet.
// Ohne BROWSER_GROUP laufen alle Tests, etwa lokal und im Workflow «Fassungen».
const PATTERNS = {
  'layout-schmal': /Layoutprüfung \w+ bei (1024|1280) px/,
  'layout-breit': /Layoutprüfung \w+ bei/,
  wortlaut: /Kein rohes Markup|Wörterbücher im Browser/,
  verweise: /(refs|release)\.spec\.mjs/,
};
const REST = 'uebrige';
export const GROUPS = [...Object.keys(PATTERNS), REST];

/** Filter für ein Playwright-Projekt: { grep, grepInvert } der Gruppe; leer ohne Gruppe. */
export function groupFilter(name) {
  if (!name) return {};
  const i = GROUPS.indexOf(name);
  if (i < 0) throw new Error(`BROWSER_GROUP «${name}» unbekannt. Möglich: ${GROUPS.join(', ')}`);
  const before = Object.values(PATTERNS).slice(0, i);
  return { grep: PATTERNS[name] || /.*/, ...(before.length ? { grepInvert: before } : {}) };
}
