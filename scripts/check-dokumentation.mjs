// Prüft, ob sich die Produktdokumentation zusammensetzen lässt: Platzhalter gültig und vollständig, Version nirgends fest
// im Text, jedes Bild vorhanden und verwendet (Regeln in scripts/lib/dokumentation.mjs). Endet mit Fehler und nennt jede Stelle.
// Aufruf im Wurzelverzeichnis, ohne installierte Pakete:
//   node scripts/check-dokumentation.mjs
// Läuft in «CI» und im Workflow «Release» vor der Veröffentlichung.
import { fileURLToPath } from 'node:url';
import { DOC_FILE, checkDoc, readDoc } from './lib/dokumentation.mjs';

try {
  if (process.argv.length > 2) throw new Error(`Unbekannte Option ${process.argv[2]}. Aufruf: node scripts/check-dokumentation.mjs`);
  const { html, files } = readDoc(fileURLToPath(new URL('../', import.meta.url)));
  const r = checkDoc(html, files);
  if (r.problems.length) throw new Error(r.problems.join('\n'));
  console.log(`${DOC_FILE}: ${r.versions} Stellen mit {{VERSION}}, ${r.images} Bilder, alles vorhanden.`);
} catch (e) { console.error(e.message); process.exit(1); }
