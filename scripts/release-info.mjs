// Angaben für eine Release, gelesen aus CHANGELOG.md (oberster Abschnitt) und release.config.json.
// Aufruf im Wurzelverzeichnis:
//   node scripts/release-info.mjs            prüft die Angaben und nennt die Version
//   node scripts/release-info.mjs --version  Version, zum Beispiel 1.3.0
//   node scripts/release-info.mjs --notes    Abschnitt der Version aus CHANGELOG.md (Text der Release)
//   node scripts/release-info.mjs --asset    Dateiname in der Release
// Endet mit Fehler, wenn die oberste Überschrift nicht stimmt oder der Abschnitt leer ist (scripts/lib/changelog.mjs).
// So entsteht keine Release ohne Beschrieb der Änderungen.
import { readFileSync } from 'node:fs';
import { changelogSection, currentVersion } from './lib/changelog.mjs';

const root = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');
const fail = (msg) => { console.error(msg); process.exit(1); };

const changelog = read('CHANGELOG.md');
let version;
try { version = currentVersion(changelog); } catch (e) { fail(e.message); }
const notes = changelogSection(changelog, version);
const cfg = JSON.parse(read('release.config.json'));
if (!/^[\w][\w.-]*$/.test(cfg.asset || '')) fail('release.config.json: Feld «asset» fehlt oder enthält unzulässige Zeichen.');

const arg = process.argv[2];
if (arg === '--version') console.log(version);
else if (arg === '--notes') console.log(notes);
else if (arg === '--asset') console.log(cfg.asset);
else if (arg) fail(`Unbekannte Option ${arg}.`);
else console.log(`Version ${version}: Abschnitt in CHANGELOG.md vorhanden, Datei ${cfg.asset}.`);
