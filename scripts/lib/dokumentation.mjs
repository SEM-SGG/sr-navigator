// Produktdokumentation. Im Repository liegen der Text (docs/sr-navigator-dokumentation.html) und die Bilder
// (docs/dokumentation/) getrennt, damit sich der Text im Browser bearbeiten lässt. scripts/build-site.mjs setzt daraus
// mit renderDoc eine einzige HTML-Datei ohne fremde Ressourcen zusammen: dist/site/dokumentation.html.
// Platzhalter im Text:
//   {{VERSION}}   Version aus CHANGELOG.md
//   {{FAVICON}}   Symbol im Browser-Tab (src/app/assets/favicon.*)
//   {{FONTS}}     Schriften IBM Plex, dieselben wie im Navigator (build-fonts.mjs)
//   {{DATA_DATE_DE}}, {{COUNT_VERSIONS_DE}}, {{LIBRARY_CHART_DE}} und weitere: Datenstand, Zahlen und Tabelle der
//                 eingebetteten Erlasse aus data/library.json (scripts/lib/dokumentation-daten.mjs)
// Ein Bild steht im Text als "dokumentation/<name>.webp".
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fontFaceCss } from '../../build-fonts.mjs';
import { faviconLinks } from './favicon.mjs';
import { DATA_NAMES, dataValues } from './dokumentation-daten.mjs';

export const DOC_FILE = 'docs/sr-navigator-dokumentation.html';
export const DOC_IMAGES = 'docs/dokumentation';

const NAMES = ['VERSION', 'FAVICON', 'FONTS', ...DATA_NAMES]; // jeder muss im Text vorkommen
const TYPES = { '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const PLACEHOLDER = new RegExp(`\\{\\{(${NAMES.join('|')})\\}\\}`, 'g');
const BROKEN = new RegExp(`\\{\\{[^{}]*\\}{0,2}|\\{(?:${NAMES.join('|')})\\b\\}*|\\b(?:${NAMES.join('|')})\\}+`, 'g');
const IMAGE = /"dokumentation\/([^"]*)"/g;
// «Version 1.2.3», «Versione 1.2.3» und «(v1.2.3)». Andere Zahlen der Form 1.2.3 (zum Beispiel Daten) zählen nicht.
const FIXED_VERSION = /(?:\bVersione? |\(v)(\d+\.\d+\.\d+)\b/g;

/**
 * Prüft den Text gegen die vorhandenen Bilder. Ergebnis { problems, versions, images }: Meldungen mit Zeile und Behebung,
 * Zahl der Stellen mit der Version, Zahl der verwendeten Bilder.
 */
export function checkDoc(html, files) {
  const problems = [];
  const used = new Set(), seen = new Set();
  let versions = 0;
  String(html).split(/\r?\n/).forEach((l, i) => {
    const at = (msg) => problems.push(`${DOC_FILE}, Zeile ${i + 1}: ${msg}`);
    for (const [, name] of l.matchAll(PLACEHOLDER)) { seen.add(name); if (name === 'VERSION') versions++; }
    for (const [text] of l.replace(PLACEHOLDER, '').matchAll(BROKEN)) at(`«${text}» ist kein gültiger Platzhalter. Erlaubt sind ${NAMES.map((n) => `{{${n}}}`).join(', ')}.`);
    for (const [, v] of l.matchAll(FIXED_VERSION)) at(`Die Version ${v} steht fest im Text. Schreibe {{VERSION}} statt der Nummer; der Bau setzt die Version aus CHANGELOG.md ein.`);
    if (/;base64,/.test(l)) at(`Eine Datei ist in den Text eingebettet. Lege sie unter ${DOC_IMAGES}/ ab und schreibe an dieser Stelle "dokumentation/<name>.webp".`);
    for (const [, name] of l.matchAll(IMAGE)) {
      used.add(name);
      if (!files.includes(name)) at(`Das Bild ${DOC_IMAGES}/${name} fehlt.`);
      else if (!TYPES[extname(name)]) at(`Das Bild ${name} hat kein bekanntes Format (${Object.keys(TYPES).join(', ')}).`);
    }
  });
  for (const n of NAMES) if (!seen.has(n)) problems.push(`${DOC_FILE}: Der Platzhalter {{${n}}} fehlt. Setze ihn wieder an seine Stelle; der Bau setzt den Wert ein.`);
  for (const f of files) if (!used.has(f)) problems.push(`${DOC_IMAGES}/${f}: Der Text verwendet dieses Bild nicht. Prüfe den Dateinamen oder lösche das Bild.`);
  return { problems, versions, images: used.size };
}

/** Text und Dateinamen der Bilder aus dem Repository. */
export function readDoc(root) {
  const file = join(root, DOC_FILE), dir = join(root, DOC_IMAGES);
  if (!existsSync(file)) throw new Error(`${DOC_FILE} fehlt. Ohne diese Datei entsteht keine Seite dokumentation.html.`);
  return { html: readFileSync(file, 'utf8'), files: existsSync(dir) ? readdirSync(dir).filter((f) => !f.startsWith('.')).sort() : [] };
}

/** Die fertige Dokumentation als eine HTML-Datei. Endet mit den Meldungen von checkDoc, wenn etwas nicht stimmt. */
export function renderDoc(root, { version }) {
  if (!/^\d+\.\d+\.\d+$/.test(version || '')) throw new Error(`Version «${version}» hat nicht die Form 1.2.3.`);
  const { html, files } = readDoc(root);
  const { problems } = checkDoc(html, files);
  if (problems.length) throw new Error(problems.join('\n'));
  const values = { VERSION: version, FAVICON: faviconLinks(root), FONTS: fontFaceCss(root, { display: 'swap' }), ...dataValues(JSON.parse(readFileSync(join(root, 'data/library.json'), 'utf8'))) };
  const image = (name) => `"data:${TYPES[extname(name)]};base64,${readFileSync(join(root, DOC_IMAGES, name)).toString('base64')}"`;
  return html.replace(PLACEHOLDER, (_, n) => values[n]).replace(IMAGE, (_, name) => image(name));
}
