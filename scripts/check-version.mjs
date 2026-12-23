// Prüft, ob eine Änderung am Navigator oder an den eingebetteten Daten eine neue Version trägt. Der Workflow «Release»
// veröffentlicht nur bei einer höheren Version in package.json; ohne sie käme die Änderung nie bei den Nutzenden an.
// Aufruf im Wurzelverzeichnis:
//   node scripts/check-version.mjs                vergleicht den Arbeitsstand mit dem gemeinsamen Vorgänger von origin/main
//   node scripts/check-version.mjs --base <ref>   vergleicht ihn mit <ref> (Workflow «CI»: HEAD^1, der Stand von main)
// Endet mit Fehler, wenn sich Eingaben des Baus geändert haben und die Version nicht höher ist.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/** Dateien, die in dist/sr-navigator.html eingehen (build.mjs), ohne die Laufzeitpakete aus package-lock.json. */
export const isBuildInput = (f) => /^(src\/|data\/library\.json$|build(-fonts)?\.mjs$|release\.config\.json$)/.test(f);

/** Laufzeitpakete aus package-lock.json als Text je Paket: Name, Version, Prüfsumme. Werkzeuge für Bau und Test (dev) zählen nicht. */
export function runtimePackages(lockText) {
  const { packages = {} } = JSON.parse(lockText);
  return Object.entries(packages).filter(([k, p]) => k && !p.dev && !p.devOptional).map(([k, p]) => `${k} ${p.version} ${p.integrity || ''}`).sort();
}

const num = (v) => { const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v || ''); if (!m) throw new Error(`Version «${v}» hat nicht die Form 1.2.3.`); return m.slice(1).map(Number); };
export function isHigher(a, b) { const x = num(a), y = num(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; }

/** Ergebnis { ok, message }. before, after: { version, lock }; files: geänderte Dateien. */
export function judgeVersion({ before, after, files }) {
  const changed = files.filter(isBuildInput);
  if (runtimePackages(before.lock).join('\n') !== runtimePackages(after.lock).join('\n')) changed.push('package-lock.json (Laufzeitpakete)');
  if (!changed.length) return { ok: true, message: `Version ${after.version}: Navigator und eingebettete Daten unverändert, keine neue Version nötig.` };
  if (isHigher(after.version, before.version)) return { ok: true, message: `Version ${before.version} -> ${after.version}: Änderung am Navigator mit neuer Version.` };
  const list = changed.slice(0, 5).join(', ') + (changed.length > 5 ? ` und ${changed.length - 5} weitere` : '');
  return { ok: false, message: `Die Version ${after.version} ist nicht höher als auf main (${before.version}), obwohl sich der Navigator ändert: ${list}.\nOhne höhere Version veröffentlicht der Workflow «Release» die Änderung nicht. Erhöhe die Version wie in AGENTS.md, Abschnitt «Grundregeln», beschrieben und ergänze CHANGELOG.md.` };
}

function git(args) {
  const r = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.error ? r.error.message : r.stderr.trim()}`);
  return r.stdout;
}

function main(argv) {
  if (argv.length && !(argv[0] === '--base' && argv.length === 2)) throw new Error('Aufruf: node scripts/check-version.mjs [--base <ref>]');
  const base = argv[1] || git(['merge-base', 'origin/main', 'HEAD']).trim();
  const at = (f) => git(['show', `${base}:${f}`]);
  const files = [...git(['diff', '--name-only', '--no-renames', base]).split('\n'), ...git(['ls-files', '--others', '--exclude-standard']).split('\n')].filter(Boolean);
  const r = judgeVersion({
    before: { version: JSON.parse(at('package.json')).version, lock: at('package-lock.json') },
    after: { version: JSON.parse(readFileSync('package.json', 'utf8')).version, lock: readFileSync('package-lock.json', 'utf8') },
    files,
  });
  (r.ok ? console.log : console.error)(r.message);
  return r.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.exit(main(process.argv.slice(2))); } catch (e) { console.error(e.message); process.exit(1); }
}
