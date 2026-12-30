// Playwright-Konfiguration für die UI-Tests (file://). Chrome: alle Tests. Firefox und Edge: Start, Abnahme (inkl. Hinzufügen gemockt), Sprachvergleich, Tastatur.
import { defineConfig } from '@playwright/test';
import { groupFilter } from './browser-groups.mjs';
const common = { acceptDownloads: true, locale: 'de-CH', timezoneId: 'Europe/Zurich', viewport: { width: 1440, height: 900 } };
export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.mjs/,
  timeout: 180000,
  expect: { timeout: 20000 },
  // Jeder Test öffnet seine eigene Seite und schreibt eigene Dateien; auch Tests derselben Datei laufen gleichzeitig.
  fullyParallel: true,
  workers: 4, // ein Prozess je Kern der Maschinen von GitHub
  reporter: [['list']],
  globalSetup: './global-setup.mjs',
  projects: [
    { name: 'chrome', ...groupFilter(process.env.BROWSER_GROUP), use: { ...common, browserName: 'chromium', launchOptions: { executablePath: '/usr/bin/google-chrome' } } },
    { name: 'firefox', testMatch: /sr\.spec\.mjs/, grep: /Start:|Abnahme|Sprachvergleich|Tastatur/, use: { ...common, browserName: 'firefox' } },
    { name: 'edge', testMatch: /sr\.spec\.mjs/, grep: /Start:|Abnahme|Sprachvergleich|Tastatur/, use: { ...common, browserName: 'chromium', channel: 'msedge' } },
  ],
});
