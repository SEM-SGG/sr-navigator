// Baut die App und die Testvariante ohne EESV (für «Erlass hinzufügen» mit gemockten Antworten aus test/fixtures/fedlex/).
import { execFile } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export default async function () {
  if (process.env.SKIP_BUILD) return;
  const run = async (args) => console.log((await promisify(execFile)('node', ['build.mjs', ...args], { cwd: root, encoding: 'utf8' })).stdout.trim());
  await Promise.all([
    run([]),
    run(['--exclude', 'cc-2021-734', '--out', 'test/app/out/sr-navigator-ohne-eesv.html']),
    run(['--built', '2026-06-01', '--out', 'test/app/out/sr-navigator-alt.html']), // für den Hinweis auf eine neuere Version
    run(['--no-update-check', '--out', 'test/app/out/sr-navigator-ohne-pruefung.html']), // Build ohne Versionsprüfung
  ]);
}
