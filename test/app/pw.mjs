// Gemeinsame Grundlage der Browsertests: ersetzt die Versionsangabe der Projektseite durch eine Attrappe.
// Ohne sie fragte jeder Test beim Start die echte Projektseite ab. Die Attrappe meldet die Version dieser Datei,
// also «aktuell». Tests, die etwas anderes brauchen, setzen mit manifestRoute() eine eigene Antwort.
// hostedRoute() liefert eine gebaute Datei unter <siteUrl>app/ aus (gehostete Fassung), ebenfalls ohne Netz.
import { test as base, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { currentVersion } from '../../scripts/lib/changelog.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const VERSION = currentVersion(readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8'));
export const CFG = JSON.parse(readFileSync(join(ROOT, 'release.config.json'), 'utf8'));
export const MANIFEST_URL = CFG.siteUrl + CFG.manifest;
export const LIST_URL = `${CFG.repoUrl}/releases`;
export const DOWNLOAD_URL = `${LIST_URL}/latest/download/${CFG.asset}`;

const HEAD = { 'access-control-allow-origin': '*', 'content-type': 'application/json; charset=utf-8' };

/** Antwort auf die Versionsangabe festlegen: ein Objekt (JSON), eine Zahl (HTTP-Status) oder 'offline'. Gilt für Seite oder Kontext. */
export async function manifestRoute(target, answer) {
  const log = { count: 0 };
  await target.route(MANIFEST_URL, (route) => {
    log.count++;
    if (answer === 'offline') return route.abort('internetdisconnected');
    if (typeof answer === 'number') return route.fulfill({ status: answer, headers: HEAD, body: '{}' });
    return route.fulfill({ status: 200, headers: HEAD, body: JSON.stringify(answer) });
  });
  return log;
}

export const HOSTED_URL = CFG.siteUrl + 'app/';
const SITE_ORIGIN = new URL(CFG.siteUrl).origin;

/**
 * Liefert die Datei file unter HOSTED_URL (auch app/index.html) aus, als wäre sie auf der Projektseite. Alle anderen
 * Anfragen an den Ursprung der Projektseite ausser der Versionsangabe enden mit 404 (etwa favicon.ico); nichts geht ins Netz.
 */
export async function hostedRoute(target, file) {
  const log = { count: 0 };
  const body = readFileSync(file);
  await target.route((u) => u.origin === SITE_ORIGIN && u.href !== MANIFEST_URL, (route) => {
    const u = new URL(route.request().url());
    if (u.origin + u.pathname === HOSTED_URL || u.origin + u.pathname === HOSTED_URL + 'index.html') {
      log.count++;
      return route.fulfill({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body });
    }
    return route.fulfill({ status: 404, headers: { 'content-type': 'text/plain' }, body: 'nicht vorhanden' });
  });
  return log;
}

export const currentManifest = () => ({ version: VERSION, date: '2026-01-01', url: `${LIST_URL}/download/v${VERSION}/${CFG.asset}`, notes: { de: '' } });

export const test = base.extend({
  context: async ({ context }, use) => {
    await manifestRoute(context, currentManifest());
    await use(context);
  },
  // Die Bildschirmfotos dienen der Sichtprüfung auf dem eigenen Gerät; kein Test wertet sie aus, und «CI» lädt sie nicht hoch.
  page: async ({ page }, use) => {
    if (process.env.CI) page.screenshot = async () => null;
    await use(page);
  },
});
export { expect };

/** Wartet, bis die Versionsprüfung beim Start abgeschlossen oder ausgelassen ist. */
export const updateSettled = (page) => page.waitForFunction(() => window.__srUpdateSettled === true, null, { timeout: 15000 });
