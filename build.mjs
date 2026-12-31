// Baut dist/sr-navigator.html: eine selbsttragende Datei (JS, CSS, Schriften, Icons, Bibliothek inline).
// Aufruf: node build.mjs [--out <pfad>] [--exclude <id,id>] [--dev]
//   --exclude    Erlasse nicht einbetten (Testvariante für «Erlass hinzufügen»)
// Fehlt data/library.json oder ein Modul aus src/core, endet der Bau mit Fehler und schreibt keine Datei.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fontFaceCss } from './build-fonts.mjs';
import { faviconLinks } from './scripts/lib/favicon.mjs';
import { currentVersion } from './scripts/lib/changelog.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const OUT = resolve(ROOT, opt('--out', 'dist/sr-navigator.html'));
const p = (...x) => join(ROOT, ...x);
const readJson = (f) => JSON.parse(readFileSync(f, 'utf8'));

// ------------------------------------------------------------ Daten
const LIB = 'data/library.json';
const lib = readJson(p(LIB));
if (lib.schema !== 2) throw new Error(`${LIB}: schema ${lib.schema}, erwartet 2`);
const exclude = new Set(String(opt('--exclude', '')).split(',').filter(Boolean));
const order = (lib.order || Object.keys(lib.works)).filter((id) => lib.works[id] && !exclude.has(id));

function summarize(b) {
  const st = b.stages || [];
  return {
    id: b.work.id, sr: b.work.sr, abbr: b.work.abbr, title: b.work.title, short: b.work.short, status: b.work.status,
    fetched: b.fetched, versions: (b.timeline || []).length, xmlVersions: st.length,
    xmlFrom: st.length ? st[0].date : null, xmlTo: st.length ? st[st.length - 1].date : null,
    langs: b.langs || ['de', 'fr', 'it'], units: Object.keys(b.units || {}).length,
  };
}

// ------------------------------------------------------------ Oberfläche (src/app) mit Kernbibliothek (src/core)
const bundle = await build({
  entryPoints: [p('src/app/main.js')],
  bundle: true, write: false, format: 'iife', target: ['chrome110', 'firefox115', 'safari16.4', 'edge110'],
  minify: !flag('--dev'), legalComments: 'none', charset: 'utf8',
  external: ['html2canvas', 'dompurify', 'canvg', 'core-js'],
  logLevel: 'warning',
});
const js = bundle.outputFiles[0].text;

// ------------------------------------------------------------ CSS und Schriften (IBM Plex aus build-fonts.mjs; tokens → styles → styles-sr)
const fontCss = fontFaceCss(ROOT);
const css = ['tokens.css', 'styles.css', 'styles-sr.css'].map((f) => readFileSync(p('src/app', f), 'utf8')).join('\n');
const icons = readFileSync(p('src/app/assets/icons.svg'), 'utf8').replace(/<\?xml[^>]*>/, '');

// ------------------------------------------------------------ Daten einbetten (je Erlass gzip + base64, beim Öffnen entpackt)
const gz = (obj) => gzipSync(Buffer.from(JSON.stringify(obj)), { level: 9 }).toString('base64');
const index = { order, works: Object.fromEntries(order.map((id) => [id, summarize(lib.works[id])])) };
// Version aus CHANGELOG.md (oberster Abschnitt); Adressen für den Hinweis auf eine neuere Version aus release.config.json.
// --built JJJJ-MM-TT setzt das Build-Datum (für Tests des Hinweises), --repo-url übersteuert das Repository.
const version = currentVersion(readFileSync(p('CHANGELOG.md'), 'utf8'));
const relFile = p('release.config.json');
const release = existsSync(relFile) ? readJson(relFile) : null;
if (release && opt('--repo-url', null)) release.repoUrl = opt('--repo-url');
const builtAt = opt('--built', null) ? new Date(opt('--built') + 'T12:00:00Z').toISOString() : new Date().toISOString();
const meta = { built: builtAt, version, release, library: LIB, generated: lib.generated || null, excluded: [...exclude] };
// Die Versionsprüfung ruft version.json von der Projektseite ab. Nur dieser Ursprung kommt zu Fedlex hinzu.
if (release && args.includes('--no-update-check')) { delete release.siteUrl; delete release.manifest; }
const siteOrigin = release && /^https:\/\/[\w-]+\.github\.io\/[\w.-]+\/$/.test(release.siteUrl || '') && release.manifest ? new URL(release.siteUrl).origin : null;
const enc = (s) => s.replace(/<\/script/gi, '<\\/script');
// Nur das eigene Skript darf laufen. Der Hash gilt für genau den Text zwischen <script> und </script>.
const script = enc(js);
const scriptHash = createHash('sha256').update(script, 'utf8').digest('base64');
const csp = [
  "default-src 'none'", `script-src 'sha256-${scriptHash}'`, "style-src 'unsafe-inline'", 'img-src data: blob:', 'font-src data:',
  `connect-src https://fedlex.data.admin.ch${siteOrigin ? ' ' + siteOrigin : ''}`, "base-uri 'none'", "form-action 'none'",
].join('; ');

const htmlOut = `<!DOCTYPE html>
<html lang="de-CH">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="description" content="SR-Navigator: Änderungen an Erlassen der Systematischen Rechtssammlung nachvollziehen, vergleichen und exportieren.">
<title>SR-Navigator</title>
${faviconLinks(ROOT)}
<style>${fontCss}</style>
<style>${css}</style>
</head>
<body>
<div hidden aria-hidden="true">${icons}</div>
<div id="app"></div>
<script type="application/json" id="sr-meta">${enc(JSON.stringify(meta))}</script>
<script type="application/json" id="sr-index">${enc(JSON.stringify(index))}</script>
${order.map((id) => `<script type="application/octet-stream" id="sr-work-${id}" data-enc="gz64">${gz(lib.works[id])}</script>`).join('\n')}
<script>${script}</script>
</body>
</html>
`;
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT + '.tmp', htmlOut);
renameSync(OUT + '.tmp', OUT);
const size = statSync(OUT).size;
console.log(`${OUT.replace(ROOT + '/', '')}: ${(size / 1024 / 1024).toFixed(2)} MB | Daten: ${LIB} (${order.join(', ')})`);
if (size > 8 * 1024 * 1024) console.warn('WARNUNG: Datei grösser als 8 MB');
