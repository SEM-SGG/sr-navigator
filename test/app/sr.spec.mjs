// UI-Tests SR-Navigator gegen dist/sr-navigator.html über file:// (SPEC §8): Start ohne Fehler und ohne Netz, jeder Arbeitsablauf
// aus SPEC §7, Exporte mit gültigen Dateien, Abruf von Fedlex gemockt (test/fixtures/fedlex/) und einmal echt, Abnahme (Übergabe §12).
// Aufruf: npx playwright test -c test/app/playwright.config.mjs test/app/sr.spec.mjs
import { buildFromRaw } from '../../scripts/build-data.mjs';
import { FIXTURES } from '../core/rohdaten.mjs';
import { test, expect, MANIFEST_URL, manifestRoute, currentManifest, updateSettled } from './pw.mjs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { PDFDocument } from 'pdf-lib';
import { layoutCheck, buttonCheck, gotoHash, mockFedlex, eesvFiles, eesvFetched } from './helpers.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const APP = 'file://' + join(ROOT, 'dist/sr-navigator.html');
const APP_NO_EESV = 'file://' + join(ROOT, 'test/app/out/sr-navigator-ohne-eesv.html');
const OUT = join(ROOT, 'test/app/out');
mkdirSync(OUT, { recursive: true });
const AIG = 'cc-2007-758';
const EMBEDDED = JSON.parse(readFileSync(join(ROOT, 'data/library.json'), 'utf8')).order;

async function open(page, hash = '#/bibliothek', app = APP) {
  const log = { errors: [], requests: [] };
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push('pageerror: ' + e.message));
  page.on('request', (r) => { const u = r.url(); if (!/^(file|data|blob):/.test(u) && u !== MANIFEST_URL) log.requests.push(u); });
  await page.goto(app + hash);
  await page.waitForFunction(() => window.__sr && window.__sr.ready, null, { timeout: 30000 });
  await page.waitForTimeout(150);
  return log;
}
const nav = gotoHash;
/** Bestimmung mit mindestens zwei Fassungen im Wortlaut (für Chronologie mit Wort-Diff). */
async function changedBlock(page, prefer = 'art_5') {
  return page.evaluate((prefer) => {
    const d = window.__sr.data();
    const units = [prefer, ...d.unitOrder.filter((u) => u !== prefer)];
    for (const u of units) {
      for (const v of d.versions(u, 'de')) for (const b of v.blocks || []) {
        if (!b.t || b.ty) continue;
        const h = d.history(u, 'de', b.k);
        if (h.length >= 2 && h[h.length - 1].block && h[h.length - 2].block && d.exists(u, 'de', d.current.id) && (d.version(u, 'de', d.current.id).blocks || []).some((x) => x.k === b.k)) return { u, k: b.k, n: h.length };
      }
    }
    return null;
  }, prefer);
}

// ------------------------------------------------------------------ Start
test('Start: Bibliothek ohne Konsolenfehler, Netzwerkzugriff allein auf die Versionsangabe, eingebettete Erlasse und Erlasswahl', async ({ page }) => {
  const log = await open(page, '#/');
  await updateSettled(page);
  await expect(page.locator('h1.unit-title')).toHaveText('Erlasse der Bibliothek');
  const items = page.locator('.lib-item');
  const n = await items.count();
  expect(n).toBeGreaterThanOrEqual(2);
  await expect(page.locator('.lib-item[data-work="cc-2007-758"] .lib-abbr')).toContainText('AIG');
  await expect(page.locator('.lib-item[data-work="cc-2007-758"]')).toContainText('fest eingebettet');
  await expect(page.locator('.lib-item[data-work="cc-2007-758"] .btn-remove')).toHaveCount(0); // eingebettet: nicht entfernbar
  await page.click('#btn-work');
  await expect(page.locator('.wp-item')).toHaveCount(n);
  await page.locator('.wp-item').first().click();
  await expect(page).toHaveURL(/#\/uebersicht\?w=cc-2007-758/);
  await expect(page.locator('.ov-head h1')).toContainText('AIG');
  await page.waitForTimeout(300);
  expect(log.errors).toEqual([]);
  expect(log.requests).toEqual([]);
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain(`connect-src https://fedlex.data.admin.ch ${new URL(MANIFEST_URL).origin};`);
});

// ------------------------------------------------------------------ Abnahme (Übergabe §12)
test('Abnahme a: Bestimmung im AIG finden und Chronologie mit Wort-Diff sehen', async ({ page }) => {
  const t0 = Date.now();
  const log = await open(page, `#/lesen?w=${AIG}`);
  await page.fill('#toc-q', 'Art. 5');
  await page.press('#toc-q', 'Enter');
  await expect(page).toHaveURL(/u=art_5/);
  await expect(page.locator('.unit-head .unit-label')).toContainText('Art. 5');
  const cb = await changedBlock(page, 'art_5');
  expect(cb).not.toBeNull();
  if (cb.u !== 'art_5') await nav(page, `#/lesen?w=${AIG}&u=${cb.u}`);
  await page.locator(`.blk[data-k="${cb.k}"]`).click();
  const panel = page.locator('aside.panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.chron .step')).toHaveCount(cb.n);
  await expect(panel.locator('.step-text ins, .step-text del').first()).toBeVisible();
  // Diff nie nur über Farbe
  const deco = await panel.locator('.step-text ins, .step-text del').first().evaluate((e) => getComputedStyle(e).textDecorationLine);
  expect(deco).toMatch(/underline|line-through/);
  await expect(panel.locator('.events')).toBeVisible();
  expect(Date.now() - t0).toBeLessThan(60000);
  expect(log.errors).toEqual([]);
});

test('Abnahme b und c: zwei Fassungen vergleichen, Vergleich als PNG und PDF mit korrektem Zitat exportieren', async ({ page }) => {
  const log = await open(page, `#/lesen?w=${AIG}`);
  const cb = await changedBlock(page, 'art_5');
  const stages = await page.evaluate(({ u, k }) => { const d = window.__sr.data(); const h = d.history(u, 'de', k); return { a: d.prevStage(h[h.length - 1].stage).id, b: h[h.length - 1].stage }; }, cb);
  await nav(page, `#/vergleich?w=${AIG}&u=${cb.u}&a=${stages.a}&b=${stages.b}`);
  await expect(page.locator('.cmp .cmp-row.st-changed, .cmp .cmp-row.st-ins').first()).toBeVisible();
  const cite = await page.locator('.unit-head .unit-title').textContent();
  expect(cite).toMatch(/^Art\. \S+ AIG$/);
  await page.locator('#cmp-a').selectOption(stages.a);
  // Redline
  await page.getByRole('button', { name: 'Redline' }).click();
  await expect(page.locator('.cmp-redline')).toBeVisible();
  await page.getByRole('button', { name: 'Nebeneinander' }).click();
  // PNG
  await page.locator('.export-menu > button').first().click();
  const [png] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'PNG A4' }).click()]);
  const pngPath = join(OUT, 'export-vergleich.png');
  await png.saveAs(pngPath);
  expect(png.suggestedFilename()).toMatch(new RegExp(`^${cite.replace(/[^\p{L}\p{N}]+/gu, '-')}_Vergleich_A4\\.png$`, 'u'));
  const buf = readFileSync(pngPath);
  expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(buf.readUInt32BE(16)).toBe(794 * 2); // Breite A4-Karte, 2-fach
  // PDF
  await page.locator('.export-menu > button').first().click();
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'PDF A4' }).click()]);
  const pdfPath = join(OUT, 'export-vergleich.pdf');
  await pdf.saveAs(pdfPath);
  const doc = await PDFDocument.load(readFileSync(pdfPath));
  expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
  expect(doc.getTitle()).toContain(cite);
  expect(doc.getCreator()).toBe('SR-Navigator');
  expect(log.errors).toEqual([]);
});

test('Abnahme d: weiteren Erlass über die SR-Nummer hinzufügen (gemockt, Antworten aus test/fixtures/fedlex/)', async ({ page }) => {
  const mock = await mockFedlex(page);
  const log = await open(page, '#/bibliothek', APP_NO_EESV);
  await expect(page.locator('.lib-item[data-work="cc-2021-734"]')).toHaveCount(0);
  await page.fill('#lib-q', '142.206');
  await page.click('#btn-lib-search');
  const row = page.locator('tr[data-work="cc-2021-734"]');
  await expect(row).toContainText('EESV');
  await expect(row).toContainText('in Kraft');
  await row.locator('.btn-add').click();
  await expect(page.locator('.job')).toBeVisible();
  await expect(page.locator('.job')).toContainText(/Datei \d+ von \d+|Metadaten|verarbeitet|erstellt/);
  await expect(page.locator('.lib-item[data-work="cc-2021-734"]')).toBeVisible({ timeout: 120000 });
  await expect(page.locator('.lib-item[data-work="cc-2021-734"]')).toContainText('lokal gespeichert');
  expect(mock.files).toBe(eesvFiles());
  expect(mock.missing).toEqual([]);
  await page.locator('.lib-item[data-work="cc-2021-734"] .btn-open').click();
  await expect(page.locator('.ov-head h1')).toContainText('EESV');
  await nav(page, '#/lesen?w=cc-2021-734&u=art_1');
  await expect(page.locator('.blocks .blk').first()).toBeVisible();
  // Persistenz (IndexedDB): nach dem Neuladen noch da, dann entfernen
  await page.reload();
  await page.waitForFunction(() => window.__sr && window.__sr.ready);
  await nav(page, '#/bibliothek');
  await expect(page.locator('.lib-item[data-work="cc-2021-734"]')).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await page.locator('.lib-item[data-work="cc-2021-734"] .btn-remove').click();
  await expect(page.locator('.lib-item[data-work="cc-2021-734"]')).toHaveCount(0);
  expect(log.errors).toEqual([]);
});

test('Hinzufügen: Abbruch und Fehlermeldung ohne Netz', async ({ page }) => {
  const mock = await mockFedlex(page, { delayMs: 1500 });
  await open(page, '#/bibliothek', APP_NO_EESV);
  await page.fill('#lib-q', '142.206');
  await page.click('#btn-lib-search');
  await page.locator('tr[data-work="cc-2021-734"] .btn-add').click();
  await expect(page.locator('#btn-job-cancel')).toBeVisible();
  await page.click('#btn-job-cancel');
  await expect(page.locator('.toast')).toContainText('Abruf abgebrochen');
  await expect(page.locator('.job')).toHaveCount(0);
  await expect(page.locator('.lib-item[data-work="cc-2021-734"]')).toHaveCount(0);
  mock.offline = true;
  await page.click('#btn-lib-search');
  await expect(page.locator('.notice-error')).toContainText('Keine Verbindung zu Fedlex');
});

test('Echter Abruf gegen Fedlex: ETIASV (SR 142.207) suchen und hinzufügen', async ({ page }) => {
  test.skip(!!process.env.NO_NET, 'ohne Netz');
  test.setTimeout(300000);
  const log = await open(page, '#/bibliothek');
  await page.fill('#lib-q', '142.207');
  await page.click('#btn-lib-search');
  const row = page.locator('tr[data-work="cc-2026-474"]');
  await expect(row).toContainText('ETIASV', { timeout: 120000 });
  await row.locator('.btn-add').click();
  await expect(page.locator('.lib-item[data-work="cc-2026-474"]')).toBeVisible({ timeout: 240000 });
  await page.locator('.lib-item[data-work="cc-2026-474"] .btn-open').click();
  await expect(page.locator('.ov-head h1')).toContainText('ETIASV');
  expect(log.requests.every((u) => u.startsWith('https://fedlex.data.admin.ch/'))).toBe(true);
  expect(log.errors).toEqual([]);
});

// ------------------------------------------------------------------ Arbeitsabläufe SPEC §7
test('Übersicht: Kennzahlen, Zeitstrahl aller Fassungen, ändernde Erlasse, Matrix öffnet Vergleich, hängige Vorhaben', async ({ page }) => {
  const log = await open(page, `#/uebersicht?w=${AIG}`);
  await expect(page.locator('#fig-versions .fig-v')).toHaveText(/\d+/);
  await expect(page.locator('.vt-seg.vt-xml').first()).toBeVisible();
  await expect(page.locator('.vt-seg.vt-pdf').first()).toBeVisible();
  await expect(page.locator('.vt-now')).toHaveCount(1);
  await expect(page.locator('.vt-today')).toHaveText('heute');
  await expect(page.locator('.acts-table tbody tr').first()).toBeVisible();
  await expect(page.locator('.acts-table a.ext').first()).toHaveAttribute('href', /^https:\/\/fedlex\.data\.admin\.ch\/eli\/oc\//);
  await expect(page.locator('.acts-table a.ext').first()).toHaveAttribute('rel', 'noopener noreferrer');
  const cell = page.locator('.mx-cell button').first();
  await cell.click();
  await expect(page).toHaveURL(/#\/vergleich\?/);
  await expect(page.locator('.cmp')).toBeVisible();
  await nav(page, `#/uebersicht?w=${AIG}`);
  await expect(page.locator('#pd-h')).toHaveText('Hängige Vorhaben');
  expect(log.errors).toEqual([]);
});

test('Lesen: Fassungswahl über Liste, Pfeile und Leiste, Sicht «In Kraft am», Redline, Herkunft und Fussnoten', async ({ page }) => {
  const log = await open(page, `#/lesen?w=${AIG}&u=art_5`);
  const st = await page.evaluate(() => { const d = window.__sr.data(); return { cur: d.current.id, first: d.first.id, firstDate: d.first.date, n: d.stages.length, second: d.stages[1] && d.stages[1].id, secondDate: d.stages[1] && d.stages[1].date }; });
  await expect(page.locator('#read-stage')).toHaveValue(st.cur);
  await expect(page.locator('.sbar .sbar-item')).toHaveCount(st.n);
  await page.locator('.sbar .sbar-item').first().click();
  await expect(page).toHaveURL(new RegExp(`s=${st.first}`));
  await page.getByRole('button', { name: 'Nächste Fassung' }).click();
  await expect(page).toHaveURL(new RegExp(`s=${st.second}`));
  await page.getByRole('button', { name: 'Heute in Kraft' }).click();
  await expect(page.locator('#read-stage')).toHaveValue(st.cur);
  // In Kraft am: exakt über stageAt
  await page.getByRole('button', { name: 'In Kraft am …' }).click();
  await page.fill('#read-date', st.secondDate);
  await page.dispatchEvent('#read-date', 'change');
  await expect(page.locator('.unit-meta')).toContainText(await page.evaluate((id) => window.__sr.data().stageLabel(id), st.second));
  const before = new Date(st.firstDate); before.setDate(before.getDate() - 1);
  await page.fill('#read-date', before.toISOString().slice(0, 10));
  await page.dispatchEvent('#read-date', 'change');
  await expect(page.locator('.notice')).toContainText('Keine Fassung mit Wortlaut');
  await expect(page.locator('.events')).toBeVisible();
  // Redline, Herkunft, Fussnoten
  await nav(page, `#/lesen?w=${AIG}&u=art_5&red=1&s=${st.cur}`);
  await expect(page.locator('.mark.has-origin').first()).toBeVisible();
  await expect(page.locator('.mark-code').first()).toHaveText(/^(AS|ELI) /);
  const fn = page.locator('.fns a').first();
  await expect(fn).toHaveAttribute('href', /^https:\/\/(fedlex\.data\.admin\.ch|www\.fedlex\.admin\.ch)\//);
  await expect(fn).toHaveAttribute('target', '_blank');
  await expect(fn).toHaveAttribute('rel', 'noopener noreferrer');
  // Filter nach Erlass hebt hervor
  const act = await page.locator('#toc-act option').nth(1).getAttribute('value');
  await page.locator('#toc-act').selectOption(act);
  await expect(page).toHaveURL(new RegExp('act=' + encodeURIComponent(act).replace(/%2F/g, '(%2F|/)')));
  await expect(page.locator('.toc-mark.is-hit').first()).toBeVisible();
  expect(log.errors).toEqual([]);
});

test('Suche: Fundstelle mit Buchstabe, anderer Erlass, ganze Bibliothek; die Trefferliste bleibt beim Wechsel des Erlasses', async ({ page }) => {
  const log = await open(page, `#/lesen?w=${AIG}&u=art_1`);
  const find = async (q) => { await page.fill('#toc-q', q); await page.press('#toc-q', 'Enter'); };
  await find('Art. 5 Abs. 1 Bst. a');
  await expect(page).toHaveURL(/u=art_5&k=p1\.a&/);
  await expect(page.locator('aside.panel .panel-title')).toHaveText('Art. 5 Abs. 1 Bst. a AIG');
  await find('Art. 5 Abs. 99');
  await expect(page.locator('.toast-warning')).toContainText('Diese Unterteilung gibt es in der gewählten Fassung nicht');
  await find('Art. 3 AsylG');
  await expect(page).toHaveURL(/w=cc-1999-358&u=art_3&/);
  await expect(page.locator('.unit-meta')).toContainText('Art. 3 AsylG');
  await nav(page, `#/lesen?w=${AIG}`);
  await find('Visum');
  await expect(page.locator('.search-work')).toHaveCount(0);
  await page.getByRole('button', { name: 'ganze Bibliothek' }).click();
  await expect(page).toHaveURL(/qa=1/);
  await expect(page.locator('.search-work', { hasText: 'VEV' })).toBeVisible();
  const works = await page.locator('.search-work').allTextContents();
  const hit = page.locator('.search-group', { has: page.locator('.search-work', { hasText: 'VEV' }) }).locator('li a').nth(3);
  await hit.click();
  await expect(page).toHaveURL(/w=cc-2018-493/);
  await expect(page.locator('.unit-meta')).toContainText('VEV');
  await expect(page.locator('.search-work')).toHaveText(works);
  await expect.poll(() => page.locator('.toc-scroll').evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  expect(log.errors).toEqual([]);
  expect(log.requests).toEqual([]);
});

test('Kopieren: Zitat, Wortlaut mit Quelle und Link; der Link öffnet dieselbe Stelle und Fassung', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const log = await open(page, `#/lesen?w=${AIG}&u=art_5&k=p1`);
  const cur = await page.evaluate(() => { const d = window.__sr.data(); return { id: d.current.id, label: d.stageName(d.current.id) }; });
  const copy = async (box, item) => {
    await page.locator(`${box} .copy-menu > button`).click();
    await page.getByRole('menuitem', { name: item }).click();
    await expect(page.locator('.toast-success').last()).toContainText('kopiert');
    return page.evaluate(() => navigator.clipboard.readText());
  };
  expect(await copy('.panel', 'Zitat')).toBe('Art. 5 Abs. 1 AIG');
  const text = (await copy('.panel', 'Wortlaut mit Quelle')).split('\n');
  expect(text[0]).toBe('Art. 5 Abs. 1 AIG');
  expect(text.some((l) => l.startsWith('a. '))).toBe(true);
  expect(text.join(' ')).not.toMatch(/<\/?\w+>/);
  expect(text.at(-1)).toBe(`Quelle: Fedlex, SR 142.20, Stand ${cur.label}.`);
  const url = await copy('.panel', 'Link zu dieser Stelle');
  expect(url).toBe(`https://sem-sgg.github.io/sr-navigator/app/#/lesen?w=${AIG}&u=art_5&k=p1&s=${cur.id}&ui=de`);
  await page.keyboard.press('Escape');
  await expect(page.locator('aside.panel')).toHaveCount(0);
  expect(await copy('.unit-actions', 'Zitat')).toBe('Art. 5 AIG');
  await nav(page, new URL(url).hash);
  await expect(page.locator('.panel-title')).toHaveText('Art. 5 Abs. 1 AIG');
  // Bestimmung, die es in der gewählten Fassung nicht gibt: Der Wortlaut lässt sich nicht kopieren
  await nav(page, `#/lesen?w=${AIG}&u=art_5&k=p99`);
  await page.locator('.panel .copy-menu > button').click();
  await expect(page.getByRole('menuitem', { name: 'Wortlaut mit Quelle' })).toBeDisabled();
  expect(log.errors).toEqual([]);
  expect(log.requests).toEqual([]);
});

test('Platz für den Rechtstext: Herkunft eingeklappt, Leiste der Fassungen abschaltbar, Wahl bleibt gespeichert', async ({ page }) => {
  const log = await open(page, `#/lesen?w=${AIG}&u=art_5`);
  const top = () => page.locator('.legal-read').evaluate((e) => Math.round(e.getBoundingClientRect().top));
  const before = await top();
  expect(before).toBeLessThan(750); // Fenster 900 px hoch: Der Wortlaut beginnt sichtbar
  await expect(page.locator('.act-name').first()).toBeHidden();
  await page.getByLabel('Leiste der Fassungen').uncheck();
  await expect(page.locator('.sbar')).toHaveCount(0);
  await expect(page.locator('#read-stage')).toBeVisible();
  expect(await top()).toBeLessThan(before);
  await page.getByRole('button', { name: 'Bezeichnungen zeigen' }).click();
  await expect(page.locator('.act-name').first()).toBeVisible();
  await page.waitForTimeout(200);
  await page.reload();
  await page.waitForFunction(() => window.__sr && window.__sr.ready);
  await expect(page.locator('.sbar')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Bezeichnungen ausblenden' })).toBeVisible();
  expect(log.errors).toEqual([]);
});

test('Künftige Fassung: «beschlossen, noch nicht in Kraft», schraffiert und beschriftet, ab ihrem Datum «in Kraft»', async ({ page }) => {
  // Jüngster Stand des AIG mit geänderter Bestimmung. Die Uhr steht am Vortag: So ist er künftig, egal wann der Test läuft.
  const { stages, units } = JSON.parse(readFileSync(join(ROOT, 'data/library.json'), 'utf8')).works[AIG];
  const unitOf = (s) => Object.keys(units).find((id) => (units[id].versions.de || []).some((v) => v.stage === s.id && !v.repealed));
  const st = stages.slice(1).reverse().find(unitOf);
  const hash = `#/lesen?w=${AIG}&u=${unitOf(st)}&s=${st.id}`;
  await page.clock.setFixedTime(new Date(Date.parse(`${st.date}T12:00:00Z`) - 864e5));
  await open(page, hash);
  await expect(page.locator('.unit-meta .stag-future')).toHaveText('beschlossen, noch nicht in Kraft');
  await expect(page.locator('.notice-future')).toBeVisible();
  const bg = await page.locator('.sbar-item.is-future').first().evaluate((e) => getComputedStyle(e).backgroundImage);
  expect(bg).toContain('repeating-linear-gradient');
  await page.clock.setFixedTime(new Date(`${st.date}T12:00:00Z`));
  await page.reload();
  await expect(page.locator('.unit-meta .stag')).toHaveText('in Kraft');
  await expect(page.locator('.notice-future')).toHaveCount(0);
});

// ------------------------------------------------------------------ Geltende Fassung ohne Wortlaut, unbekannte Angaben in Links
// Eigener kleiner Erlass an der Stelle der VEV, damit neue Fassungen auf Fedlex die Erwartungen nicht verändern.
const VEV = 'cc-2018-493';
const PDF_2027 = 'https://fedlex.data.admin.ch/filestore/beispiel-20270115.pdf';
function appWithGap(name, timelineAfter, lastEnd = timelineAfter.length ? '2027-01-14' : null) {
  const O = 'oc/2018/1', A = 'oc/2026/1';
  const L = (x) => ({ de: x, fr: x, it: x });
  const v = (stage, num, t, o = O) => ({ stage, label: `Art. ${num}`, title: 'Titel', blocks: [{ k: 'p1', d: 0, l: '1', t, o }] });
  const unit = (id, num, list) => ({ id, type: 'article', num, versions: L(list) });
  const bundle = {
    schema: 2, fetched: '2026-12-01', langs: ['de', 'fr', 'it'], notes: [], pending: [],
    work: { id: VEV, sr: '142.204', eli: 'https://fedlex.data.admin.ch/eli/cc/2018/493', abbr: { de: 'VEV', fr: 'OEV', it: 'OEV' }, title: L('Verordnung'), short: L('VEV'), base: O },
    toc: ['1', '2'].map((n) => ({ id: 'art_' + n, type: 'article', parent: null, num: n, from: '20250101', to: null })),
    acts: [{ id: A, kind: 'amendment', as: {}, title: {}, label: {}, inForce: ['2026-10-01'], changes: [] }],
    stages: [
      { id: '20250101', date: '2025-01-01', end: '2026-09-30', order: 0, acts: [], gap: 0, langs: ['de', 'fr', 'it'] },
      { id: '20261001', date: '2026-10-01', end: lastEnd, order: 1, acts: [A], gap: 0, langs: ['de', 'fr', 'it'] },
    ],
    timeline: [
      { date: '2025-01-01', end: '2026-09-30', stage: '20250101', pdf: L(null), acts: [] },
      { date: '2026-10-01', end: lastEnd, stage: '20261001', pdf: L(null), acts: [A] },
      ...timelineAfter,
    ],
    units: {
      art_1: unit('art_1', '1', [v('20250101', '1', 'Alter Wortlaut der Bestimmung.'), v('20261001', '1', 'Neuer Wortlaut der Bestimmung.', A)]),
      art_2: unit('art_2', '2', [v('20250101', '2', 'Bestimmung nach Artikel 1.'), { stage: '20261001', label: 'Art. 2', title: '', repealed: true, blocks: [] }]),
    },
  };
  const tag = `id="sr-work-${VEV}" data-enc="gz64">`;
  const src = readFileSync(join(ROOT, 'dist/sr-navigator.html'), 'utf8');
  const i = src.indexOf(tag) + tag.length;
  const file = join(OUT, name);
  writeFileSync(file, src.slice(0, i) + gzipSync(JSON.stringify(bundle)).toString('base64') + src.slice(src.indexOf('</script>', i)));
  return 'file://' + file;
}
const GAP = [{ date: '2027-01-15', end: null, stage: null, pdf: { de: PDF_2027, fr: null, it: null }, acts: [] }];

test('Geltende Fassung ohne Wortlaut: Die abgelöste Fassung heisst nirgends «in Kraft», ein Hinweis führt zum PDF', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.clock.setFixedTime('2027-01-20T12:00:00Z');
  const log = await open(page, `#/lesen?w=${VEV}&u=art_1`, appWithGap('sr-navigator-luecke.html', GAP));
  const tag = page.locator('.unit-meta .stag');
  await expect(tag).toHaveText('letzte Fassung mit Wortlaut, abgelöst am 15. Januar 2027');
  const note = page.locator('.unit-notes .notice-warning');
  await expect(note).toContainText('Heute gilt die Fassung vom 15. Januar 2027.');
  await expect(note.locator('a')).toHaveAttribute('href', PDF_2027);
  await expect(page.locator('#read-stage option:checked')).toHaveText('● 1. Oktober 2026, abgelöst am 15. Januar 2027');
  await expect(page.locator('.sbar-item.is-today')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Heute in Kraft' })).toHaveCount(0);
  const picker = await page.locator('.stage-picker').evaluate((e) => [e.textContent, ...[...e.querySelectorAll('[title]')].map((x) => x.title)].join(' '));
  expect(picker).not.toContain('in Kraft');
  expect(await page.evaluate(layoutCheck)).toEqual([]);
  await page.locator('.unit-actions .copy-menu > button').click();
  await page.getByRole('menuitem', { name: 'Wortlaut mit Quelle' }).click();
  await expect(page.locator('.toast-success')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).not.toContain('in Kraft');
  // Frühere Fassung: unverändert, und der Knopf führt zur letzten Fassung mit Wortlaut
  await nav(page, `#/lesen?w=${VEV}&u=art_1&s=20250101`);
  await expect(tag).toHaveText('frühere Fassung');
  await expect(note).toHaveCount(0);
  await page.getByRole('button', { name: 'Letzte mit Wortlaut' }).click();
  await expect(tag).toContainText('abgelöst am 15. Januar 2027');
  // Sicht «In Kraft am …»: ein Hinweis, nicht zwei
  await nav(page, `#/lesen?w=${VEV}&u=art_1&m=datum&d=2027-01-20`);
  await expect(page.locator('.unit-notes .notice')).toHaveCount(1);
  await expect(page.locator('.unit-notes .notice a')).toHaveAttribute('href', PDF_2027);
  // Übersicht: Tabelle, Matrix und Verweisstruktur
  await nav(page, `#/uebersicht?w=${VEV}`);
  await expect(page.locator('.vt-table .stag-current')).toHaveCount(1);
  await expect(page.locator('.vt-table tr.is-pdf .stag-current')).toHaveText('in Kraft');
  await expect(page.locator('.mx-h').last()).toHaveAttribute('title', 'Fassung vom 1. Oktober 2026, letzte Fassung mit Wortlaut, abgelöst am 15. Januar 2027');
  await expect(page.locator('#rs-sec .sec-note').first()).toContainText('abgelöst am 15. Januar 2027');
  await expect(page.locator('#rs-sec .sec-note').first()).not.toContainText('heute geltenden');
  for (const [ui, label, notice] of [
    ['fr', 'dernière version avec texte, remplacée le 15 janvier 2027', 'La version en vigueur aujourd’hui est celle du 15 janvier 2027.'],
    ['it', 'ultima versione con testo, sostituita il 15 gennaio 2027', 'Oggi è in vigore la versione del 15 gennaio 2027.'],
  ]) {
    await nav(page, `#/lesen?w=${VEV}&u=art_1&ui=${ui}`);
    await expect(tag).toHaveText(label);
    await expect(note).toContainText(notice);
    expect(await page.evaluate(layoutCheck)).toEqual([]);
  }
  expect(log.errors).toEqual([]);
  expect(log.requests).toEqual([]);
});

test('Geltende Fassung ohne Wortlaut und ohne PDF: Der Hinweis führt zur Fassung auf Fedlex; ohne Lücke bleibt «in Kraft»', async ({ page }) => {
  await page.clock.setFixedTime('2027-01-20T12:00:00Z');
  await open(page, `#/lesen?w=${VEV}&u=art_1`, appWithGap('sr-navigator-luecke-ohne-pdf.html', [{ ...GAP[0], pdf: { de: null, fr: null, it: null } }]));
  await expect(page.locator('.unit-notes .notice-warning a')).toHaveAttribute('href', 'https://www.fedlex.admin.ch/eli/cc/2018/493/20270115/de');
  await expect(page.locator('.unit-notes .notice-warning a')).toContainText('Fassung vom 15. Januar 2027 auf Fedlex');
  await page.goto('about:blank');
  await open(page, `#/lesen?w=${VEV}&u=art_1`, appWithGap('sr-navigator-ohne-luecke.html', []));
  await expect(page.locator('.unit-meta .stag')).toHaveText('in Kraft');
  await expect(page.locator('#read-stage option:checked')).toHaveText('● 1. Oktober 2026, in Kraft');
  await expect(page.locator('.sbar-item.is-today:not(.lg-box)')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Heute in Kraft' })).toBeDisabled();
  await expect(page.locator('.unit-notes .notice')).toHaveCount(0);
});

test('Erlass nicht mehr in Kraft: Die letzte Fassung heisst ab dem Tag nach ihrem Ende nirgends «in Kraft»', async ({ page }) => {
  const app = appWithGap('sr-navigator-ausser-kraft.html', [], '2026-12-31');
  const tag = page.locator('.unit-meta .stag'), note = page.locator('.unit-notes .notice');
  // Letzter Tag: noch in Kraft
  await page.clock.setFixedTime('2026-12-31T12:00:00Z');
  await open(page, `#/lesen?w=${VEV}&u=art_1`, app);
  await expect(tag).toHaveText('in Kraft');
  await expect(note).toHaveCount(0);
  await page.goto('about:blank');
  await page.clock.setFixedTime('2027-01-01T12:00:00Z');
  const log = await open(page, `#/lesen?w=${VEV}&u=art_1`, app);
  await expect(tag).toHaveText('nicht mehr in Kraft seit 1. Januar 2027');
  await expect(note).toHaveText(/Dieser Erlass gilt nicht mehr\..*Die letzte galt bis 31\. Dezember 2026\./);
  await expect(page.locator('#read-stage option:checked')).toHaveText('● 1. Oktober 2026, nicht mehr in Kraft seit 1. Januar 2027');
  await expect(page.locator('.sbar-item.is-today')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Letzte Fassung' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Heute in Kraft' })).toHaveCount(0);
  // Sicht «In Kraft am …»: vor und nach dem Ende
  await nav(page, `#/lesen?w=${VEV}&u=art_1&m=datum&d=2026-12-31`);
  await expect(note).toContainText('In Kraft am 31. Dezember 2026.');
  await nav(page, `#/lesen?w=${VEV}&u=art_1&m=datum&d=2027-01-01`);
  await expect(note).toContainText('Am 1. Januar 2027 nicht in Kraft.');
  await expect(note).toHaveCount(1);
  await nav(page, `#/uebersicht?w=${VEV}`);
  await expect(page.locator('.vt-table .stag-current')).toHaveCount(0);
  await expect(page.locator('.mx-h').last()).toHaveAttribute('title', /nicht mehr in Kraft seit 1\. Januar 2027/);
  await expect(page.locator('#rs-sec .sec-note').first()).toContainText('nicht mehr in Kraft seit 1. Januar 2027');
  for (const [ui, label, notice] of [
    ['fr', 'n’est plus en vigueur depuis le 1er janvier 2027', 'La dernière était en vigueur jusqu’au 31 décembre 2026.'],
    ['it', 'non più in vigore dal 1° gennaio 2027', 'L’ultima era in vigore fino al 31 dicembre 2026.'],
  ]) {
    await nav(page, `#/lesen?w=${VEV}&u=art_1&ui=${ui}`);
    await expect(tag).toHaveText(label);
    await expect(note).toContainText(notice);
    expect(await page.evaluate(layoutCheck)).toEqual([]);
  }
  expect(log.errors).toEqual([]);
});

test('Link mit unbekannter Fassung oder Einheit: eine zutreffende Meldung, keine beim normalen Wechsel', async ({ page }) => {
  await page.clock.setFixedTime('2026-12-31T12:00:00Z');
  const app = appWithGap('sr-navigator-links.html', GAP);
  const log = await open(page, `#/lesen?w=${VEV}&u=art_1&s=20270115`, app);
  const warn = page.locator('.toast-warning');
  await expect(warn).toHaveText('Von der Fassung vom 15. Januar 2027 (VEV) enthält der Navigator keinen Wortlaut. Angezeigt: Fassung vom 1. Oktober 2026.');
  await expect(page).not.toHaveURL(/s=/);
  await expect(page.locator('.unit-meta .stag')).toHaveText('in Kraft');
  await warn.getByRole('button').click();
  await nav(page, `#/lesen?w=${VEV}&u=art_1&s=19990101`);
  await expect(warn).toHaveText('VEV: Eine Fassung vom 1. Januar 1999 ist nicht bekannt. Angezeigt: Fassung vom 1. Oktober 2026.');
  await warn.getByRole('button').click();
  await nav(page, `#/lesen?w=${VEV}&u=art_999&k=p1`);
  await expect(warn).toHaveText('VEV: Die Einheit «art_999» ist nicht bekannt. Angezeigt: Art. 1.');
  await expect(page.locator('aside.panel')).toHaveCount(0);
  await warn.getByRole('button').click();
  // Weiter in derselben Ansicht: keine Wiederholung
  await page.getByLabel('Leiste der Fassungen').uncheck();
  await page.getByLabel('Änderungen gegenüber Vorfassung').check();
  await expect(page.locator('.legal-read ins').first()).toBeVisible();
  await expect(warn).toHaveCount(0);
  await nav(page, `#/chronik?w=${VEV}&u=art_998&ui=fr`);
  await expect(warn).toHaveText('OEV: l’unité «art_998» est inconnue. Affichage: art. 1.');
  await page.goto('about:blank');
  // Bekannte Angaben: aufgehobene Einheit, frühere Fassung, Wechsel des Erlasses
  await open(page, `#/lesen?w=${VEV}&u=art_2&s=20261001`, app);
  await expect(page.locator('.empty')).toContainText('Aufgehoben');
  await nav(page, `#/lesen?w=${VEV}&u=art_2&s=20250101`);
  await expect(page.locator('.unit-meta .stag')).toHaveText('frühere Fassung');
  await page.click('#btn-work');
  await page.locator('.wp-item').first().click();
  await expect(page.locator('.unit-meta')).toContainText('AIG');
  await expect(warn).toHaveCount(0);
  expect(log.errors).toEqual([]);
});

test('Chronologie breit und Ereignisliste vor der XML-Zeit', async ({ page }) => {
  const log = await open(page, `#/lesen?w=${AIG}`);
  const cb = await changedBlock(page);
  await nav(page, `#/chronik?w=${AIG}&u=${cb.u}&k=${cb.k}`);
  await expect(page.locator('.chron-wide .chron .step')).toHaveCount(cb.n);
  await expect(page.locator('.events-title')).toContainText('Ereignisse ohne Wortlaut');
  await expect(page.locator('.events-note')).toContainText('Fussnoten und Metadaten');
  await page.locator('#chr-key').selectOption('*');
  await expect(page.locator('.chron-wide .step-items').first()).toBeVisible();
  expect(log.errors).toEqual([]);
});

test('Sprachvergleich DE, FR, IT', async ({ page }) => {
  await open(page, `#/vergleich?w=${AIG}&u=art_5&cm=sprache`);
  await expect(page.locator('.cmp .cmp-headrow')).toContainText('Deutsch (DE)');
  await expect(page.locator('.cmp .cmp-headrow')).toContainText('Französisch (FR)');
  await page.locator('#cmp-lb').selectOption('it');
  await expect(page.locator('.cmp .cmp-headrow')).toContainText('Italienisch (IT)');
  await expect(page.locator('.cmp .cmp-c[lang="it"]').first()).toBeVisible();
});

test('Sammelkorb über Erlasse hinweg: PDF mit mehreren Karten', async ({ page }) => {
  const log = await open(page, `#/chronik?w=${AIG}&u=art_5&k=*`);
  await page.locator('.export-menu > button').click();
  await page.getByRole('menuitem', { name: 'In Sammelkorb (A4)' }).click();
  const other = await page.evaluate(() => window.__sr.library().map((e) => e.id).find((id) => id !== 'cc-2007-758'));
  await nav(page, `#/chronik?w=${other}&k=*`);
  await page.locator('.export-menu > button').click();
  await page.getByRole('menuitem', { name: 'In Sammelkorb (16:9)' }).click();
  await page.click('#btn-basket');
  await expect(page.locator('.bk-item')).toHaveCount(2);
  await expect(page.locator('.bk-item').first()).toContainText('AIG');
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.click('#btn-basket-pdf')]);
  const p = join(OUT, 'export-sammelkorb.pdf');
  await pdf.saveAs(p);
  const doc = await PDFDocument.load(readFileSync(p));
  expect(doc.getPageCount()).toBeGreaterThanOrEqual(2);
  expect(log.errors).toEqual([]);
});

test('Exportkarte: Titel mit Zitat, Quellenzeile «Quelle: Fedlex, SR …, Stand …. Massgebend ist die Amtliche Sammlung (Art. 15 Abs. 1 PublG).»', async ({ page }) => {
  await open(page, `#/chronik?w=${AIG}&u=art_5&k=*`);
  // Druckansicht rendert dieselbe Karte in das Dokument
  await page.evaluate(() => { window.print = () => {}; });
  await page.locator('.export-menu > button').click();
  await page.getByRole('menuitem', { name: 'Druckansicht' }).click();
  const card = page.locator('#print-root .card').first();
  await expect(card.locator('.card-title')).toHaveText('Art. 5 AIG');
  await expect(card.locator('.card-source')).toContainText(/Quelle: Fedlex, SR 142\.20, Stand \d{1,2}\. \S+ \d{4}\. Massgebend ist die Amtliche Sammlung \(Art\. 15 Abs\. 1 PublG\)\./);
  await nav(page, `#/chronik?w=${AIG}&u=art_5&k=*&ui=fr`);
  await page.locator('.export-menu > button').click();
  await page.getByRole('menuitem', { name: 'Aperçu avant impression' }).click();
  await expect(page.locator('#print-root .card .card-title').first()).toHaveText('art. 5, LEI');
  await expect(page.locator('#print-root .card .card-source').first()).toContainText(/Source: Fedlex, RS 142\.20, état au .*\(art\. 15, al\. 1, LPubl\)\./);
  await nav(page, `#/chronik?w=${AIG}&u=art_5&k=*&ui=it`);
  await page.locator('.export-menu > button').click();
  await page.getByRole('menuitem', { name: 'Anteprima di stampa' }).click();
  await expect(page.locator('#print-root .card .card-title').first()).toHaveText('art. 5 LStrI');
  await expect(page.locator('#print-root .card .card-source').first()).toContainText(/Fonte: Fedlex, RS 142\.20, stato al .*\(art\. 15 cpv\. 1 LPubb\)\./);
});

test('Aktualisieren: «Neue Fassungen laden» ergänzt den fehlenden Stand und ersetzt die ausgetauschte Datei (gemockt)', async ({ page }) => {
  const id = 'cc-2021-734';
  const mock = await mockFedlex(page);
  // Ausgangslage aus den Testdaten: Es fehlt der jüngste Stand, und der erste kennt eine alte Datei-Adresse.
  const { bundle } = await buildFromRaw(id, { root: FIXTURES });
  const first = bundle.stages[0], last = bundle.stages.at(-1);
  const old = JSON.parse(JSON.stringify({ ...bundle, stages: bundle.stages.slice(0, -1), timeline: bundle.timeline.filter((x) => x.date < last.date) }));
  old.stages[0].source.url.fr = first.source.url.fr.replace(/\.xml$/, '-alt.xml');
  const log = await open(page, '#/bibliothek', APP_NO_EESV);
  await page.locator('input[type="file"]').setInputFiles({ name: 'projekt.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ kind: 'sr-navigator-project', version: 1, works: [old], basket: [], settings: {} })) });
  await expect(page.locator(`.lib-item[data-work="${id}"]`)).toBeVisible();
  const state = () => page.evaluate(async (w) => { const { ds } = await window.__sr.open(w); return { last: ds.stages.at(-1).id, url: ds.stages[0].source.url.fr }; }, id);
  expect(await state()).toEqual({ last: old.stages.at(-1).id, url: old.stages[0].source.url.fr });

  await nav(page, `#/aktualisieren?w=${id}`);
  await page.click('#btn-check-one');
  const item = page.locator(`.upd-item[data-work="${id}"]`);
  await expect(item.locator('.upd-name .tag')).toHaveText('neu oder geändert');
  const day = (iso) => new Date(iso).toLocaleDateString('de-CH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  await expect(item.locator('.upd-list li').filter({ hasText: day(last.date) })).toContainText('Wortlaut');
  await expect(item.locator('.upd-list li').filter({ hasText: day(first.date) })).toContainText('FR');
  await item.getByRole('button', { name: 'Neue Fassungen laden' }).click();
  await expect(item).toContainText('Geladen: 1 neue und 1 ersetzte Fassungen mit Wortlaut.', { timeout: 60000 });
  expect(mock.files).toBe(eesvFiles());

  // Der neue Stand gilt sofort, bleibt nach dem Neuladen und ist bei der nächsten Prüfung unverändert.
  const neu = { last: last.id, url: first.source.url.fr };
  expect(await state()).toEqual(neu);
  await page.reload();
  await page.waitForFunction(() => window.__sr && window.__sr.ready);
  expect(await state()).toEqual(neu);
  await page.click('#btn-check-one');
  await expect(item.locator('.upd-name .tag')).toHaveText('unverändert');
  expect(mock.missing).toEqual([]);
  expect(log.errors).toEqual([]);
});

test('Aktualisieren: auf neue Fassungen prüfen (gemockt) und Ergebnis neu, geändert, unverändert', async ({ page }) => {
  const mock = await mockFedlex(page);
  // Die Testdaten sind eingefroren: Eine Fassung, die erst danach eingebaut wurde, soll am Tag der Testdaten künftig sein.
  await page.clock.setFixedTime(new Date(`${eesvFetched()}T12:00:00Z`));
  const log = await open(page, '#/aktualisieren?w=cc-2021-734');
  await page.click('#btn-check-one');
  const item = page.locator('.upd-item[data-work="cc-2021-734"]');
  await expect(item).toBeVisible({ timeout: 60000 });
  // Die Testdaten sind eingefroren. «unverändert» gilt, solange die Bibliothek jede ihrer Dateien unter derselben Adresse führt.
  const { bundle } = await buildFromRaw('cc-2021-734', { root: FIXTURES });
  const embedded = JSON.parse(readFileSync(join(ROOT, 'data/library.json'), 'utf8')).works['cc-2021-734'].stages;
  const same = bundle.stages.every((s) => { const e = embedded.find((x) => x.id === s.id); return e && bundle.langs.every((l) => e.source.url[l] === s.source.url[l]); });
  await expect(item.locator('.upd-name .tag')).toHaveText(same ? 'unverändert' : 'neu oder geändert');
  await expect(item.locator('.btn-load')).toBeVisible();
  expect(mock.missing).toEqual([]);
  expect(log.errors).toEqual([]);
});

test('Defekte Antwort von Fedlex: Meldung statt Übernahme, beim Hinzufügen und beim Aktualisieren', async ({ page }) => {
  let kaputt = true;
  await mockFedlex(page, { change: (url, body, text) => {
    if (kaputt && url.includes('/20261001/de/xml/')) return text.slice(0, text.length / 2);
    return kaputt && decodeURIComponent(body).includes('jolux:dateApplicability ?date . OPTIONAL { ?cons jolux:dateEnd') && page.url().includes('#/aktualisieren') ? '{"results":{"bindings":[]}}' : text;
  } });
  await open(page, '#/bibliothek', APP_NO_EESV);
  await page.fill('#lib-q', '142.206');
  await page.click('#btn-lib-search');
  await page.locator('tr[data-work="cc-2021-734"] .btn-add').click();
  await expect(page.locator('.lib-search')).toContainText('Fedlex hat unvollständige oder falsche Dateien geliefert (Fassung 1. Oktober 2026 DE). Nichts davon wurde übernommen.', { timeout: 60000 });
  await expect(page.locator('.lib-item[data-work="cc-2021-734"]')).toHaveCount(0);
  kaputt = false;
  await page.locator('tr[data-work="cc-2021-734"] .btn-add').click();
  await expect(page.locator('.lib-item[data-work="cc-2021-734"]')).toBeVisible({ timeout: 60000 });
  kaputt = true;
  await gotoHash(page, '#/aktualisieren?w=cc-2021-734');
  await page.click('#btn-check-one');
  await expect(page.locator('.upd-results')).toContainText(/Die Antwort von Fedlex ist unvollständig: \d+ bekannte Fassungen fehlen\. Der gespeicherte Stand bleibt unverändert\./);
});

test('Projektdatei sichern und in leerem Browser laden', async ({ page, browser }) => {
  await mockFedlex(page);
  await open(page, '#/bibliothek', APP_NO_EESV);
  await page.fill('#lib-q', '142.206');
  await page.click('#btn-lib-search');
  await page.locator('tr[data-work="cc-2021-734"] .btn-add').click();
  await expect(page.locator('.lib-item[data-work="cc-2021-734"]')).toBeVisible({ timeout: 120000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-project-save')]);
  const p = join(OUT, 'projekt.json');
  await dl.saveAs(p);
  const proj = JSON.parse(readFileSync(p, 'utf8'));
  expect(proj.kind).toBe('sr-navigator-project');
  expect(proj.works.map((w) => w.work.id)).toEqual(['cc-2021-734']);
  const ctx = await browser.newContext();
  await manifestRoute(ctx, currentManifest());
  const p2 = await ctx.newPage();
  await open(p2, '#/bibliothek', APP_NO_EESV);
  await expect(p2.locator('.lib-item[data-work="cc-2021-734"]')).toHaveCount(0);
  await p2.locator('input[type="file"]').setInputFiles(p);
  await expect(p2.locator('.lib-item[data-work="cc-2021-734"]')).toBeVisible();
  await ctx.close();
});

// ------------------------------------------------------------------ Lokal gespeicherter Stand und eingebettete Fassung
const EESV = 'cc-2021-734';
const EESV_EMB = JSON.parse(readFileSync(join(ROOT, 'data/library.json'), 'utf8')).works[EESV];
const lastStage = (b) => b.stages[b.stages.length - 1].id;
/** EESV mit anderem Abrufdatum und ohne die jüngste Fassung, wie nach einem früheren «Aktualisieren». */
const eesvBundle = (fetched) => ({ ...EESV_EMB, fetched, stages: EESV_EMB.stages.slice(0, -1), timeline: EESV_EMB.timeline.filter((x) => x.date < EESV_EMB.stages[EESV_EMB.stages.length - 1].date) });
/** Bundle in IndexedDB ablegen wie `saveWork`, danach neu laden. */
async function seedLocal(page, bundle) {
  await page.evaluate((b) => new Promise((ok, fail) => {
    const req = indexedDB.open('sr-navigator', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onerror = () => fail(req.error);
    req.onsuccess = () => {
      const tx = req.result.transaction('kv', 'readwrite');
      const { id, sr, abbr, title, short, status } = b.work;
      tx.objectStore('kv').put(b, 'work:' + id);
      tx.objectStore('kv').put([{ id, summary: { id, sr, abbr, title, short, status, fetched: b.fetched, versions: b.timeline.length, xmlVersions: b.stages.length, xmlFrom: b.stages[0].date, xmlTo: b.stages[b.stages.length - 1].date, langs: b.langs, units: Object.keys(b.units).length } }], 'works');
      tx.oncomplete = () => { req.result.close(); ok(); };
      tx.onerror = () => fail(tx.error);
    };
  }), bundle);
  await reload(page);
}
async function reload(page) {
  await page.reload();
  await page.waitForFunction(() => window.__sr && window.__sr.ready);
}
const storedKeys = (page) => page.evaluate(() => new Promise((ok, fail) => {
  const req = indexedDB.open('sr-navigator', 1);
  req.onerror = () => fail(req.error);
  req.onsuccess = () => {
    const st = req.result.transaction('kv').objectStore('kv');
    const keys = st.getAllKeys(), works = st.get('works');
    works.onsuccess = () => { req.result.close(); ok({ bundles: keys.result.filter((k) => k.startsWith('work:')), works: (works.result || []).map((x) => x.id) }); };
  };
}));
const opened = (page) => page.evaluate(async (id) => { const d = await window.__sr.open(id); return { source: d.source, fetched: d.ds.fetched, last: d.ds.stages[d.ds.stages.length - 1].id }; }, EESV);
const loadProject = (page, works) => page.locator('input[type="file"]').setInputFiles({
  name: 'projekt.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ kind: 'sr-navigator-project', version: 1, works, basket: [], settings: {} })),
});

test('Lokal gespeicherter Stand, älter als der eingebettete: Der eingebettete gilt, eine Meldung erscheint einmal', async ({ page }) => {
  const log = await open(page, `#/lesen?w=${EESV}&u=art_1`);
  await seedLocal(page, eesvBundle('2026-09-15'));
  await expect(page.locator('.legal-read')).toBeVisible();
  expect(await opened(page)).toEqual({ source: 'embedded', fetched: EESV_EMB.fetched, last: lastStage(EESV_EMB) });
  await expect(page.locator('.toast')).toHaveCount(1);
  await expect(page.locator('.toast')).toContainText('EESV');
  await expect.poll(() => storedKeys(page)).toEqual({ bundles: [], works: [] });
  await reload(page);
  await expect(page.locator('.legal-read')).toBeVisible();
  await expect(page.locator('.toast')).toHaveCount(0);
  await nav(page, '#/bibliothek');
  await expect(page.locator(`.lib-item[data-work="${EESV}"]`)).toContainText('fest eingebettet');
  expect(log.errors).toEqual([]);
});

test('Lokal gespeicherter Stand, jünger als der eingebettete, bleibt massgebend; ein nicht eingebetteter Erlass bleibt unberührt', async ({ page }) => {
  await open(page);
  await seedLocal(page, eesvBundle('2099-01-01'));
  await expect(page.locator(`.lib-item[data-work="${EESV}"]`)).toContainText('eingebettet, lokal aktualisiert');
  expect(await opened(page)).toMatchObject({ source: 'updated', fetched: '2099-01-01' });
  await expect(page.locator('.toast')).toHaveCount(0);
  await open(page, '#/bibliothek', APP_NO_EESV);
  await seedLocal(page, eesvBundle('2026-09-15'));
  await expect(page.locator(`.lib-item[data-work="${EESV}"]`)).toContainText('lokal gespeichert');
  expect(await opened(page)).toMatchObject({ source: 'local', fetched: '2026-09-15' });
  await expect(page.locator('.toast')).toHaveCount(0);
});

test('Projektdatei mit älterem Stand ersetzt weder die eingebettete noch eine jüngere lokale Fassung', async ({ page }) => {
  await open(page);
  await loadProject(page, [eesvBundle('2026-09-15')]);
  await expect(page.locator('.toast-success')).toContainText('0 Erlasse');
  await expect(page.locator('.toast-info')).toContainText('EESV');
  await expect(page.locator(`.lib-item[data-work="${EESV}"]`)).toContainText('fest eingebettet');
  expect(await opened(page)).toMatchObject({ source: 'embedded', last: lastStage(EESV_EMB) });
  expect((await storedKeys(page)).bundles).toEqual([]);
  await loadProject(page, [eesvBundle('2099-01-01')]);
  await expect(page.locator('.toast-success').last()).toContainText('1 Erlass.');
  await loadProject(page, [eesvBundle(EESV_EMB.fetched)]);
  await expect(page.locator('.toast-info')).toHaveCount(2);
  expect(await opened(page)).toMatchObject({ source: 'updated', fetched: '2099-01-01' });
});

test('Älterer lokaler Stand: Der Navigator startet auch, wenn der Speicher keine Änderung annimmt', async ({ page }) => {
  const log = await open(page);
  await page.addInitScript(() => {
    const tx = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (store, mode) { if (mode === 'readwrite' && window.__noWrite) throw new DOMException('voll', 'QuotaExceededError'); return tx.apply(this, arguments); };
    window.__noWrite = true;
  });
  await seedLocal(page, eesvBundle('2026-09-15'));
  expect(await opened(page)).toMatchObject({ source: 'embedded', last: lastStage(EESV_EMB) });
  expect((await storedKeys(page)).works).toEqual([EESV]);
});

// ------------------------------------------------------------------ Mehrere Tabs und Projektdatei (gleicher Speicher)
const badge = (page) => page.locator('#btn-basket .badge');
const importFile = (page, obj) => page.locator('input[type="file"]').setInputFiles({ name: 'projekt.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(obj)) });
const project = (p) => ({ kind: 'sr-navigator-project', version: 1, works: [], ...p });
const card = (id, unit, format = 'a4') => ({ id, kind: 'unit', unit, key: null, lang: 'de', w: AIG, format, ui: 'de' });
/** Nicht eingebetteter Erlass für die Bibliothek: EESV unter eigener Id und eigenem Kürzel. */
function localWork(id, abbr) {
  const b = structuredClone(JSON.parse(readFileSync(join(ROOT, 'data/library.json'), 'utf8')).works['cc-2021-734']);
  return { ...b, work: { ...b.work, id, abbr: { de: abbr, fr: abbr, it: abbr } } };
}
async function addCard(page, unit) {
  await page.bringToFront(); // ein Tab im Hintergrund zeichnet nur selten
  await nav(page, `#/chronik?w=${AIG}&u=${unit}&k=*`);
  await page.locator('.export-menu > button').click();
  await page.getByRole('menuitem', { name: 'In Sammelkorb (A4)' }).click();
}
async function reopen(page) {
  await page.bringToFront();
  await page.reload();
  await page.waitForFunction(() => window.__sr && window.__sr.ready);
}
const cardNames = (page) => page.locator('.bk-item .bk-text b');

test('Zwei Tabs: Sammelkorb behält alle Karten, übernimmt Reihenfolge und Entfernen', async ({ page, context }) => {
  const b = await context.newPage();
  const logs = [await open(page), await open(b)];
  await addCard(page, 'art_5');
  await addCard(page, 'art_3');
  await expect(badge(b)).toHaveText('2');
  await addCard(b, 'art_10');
  await expect(badge(b)).toHaveText('3');
  await expect(badge(page)).toHaveText('3');
  await reopen(page);
  await expect(badge(page)).toHaveText('3');
  // Umordnen und Entfernen wirken im anderen Tab; Entferntes kehrt mit dessen nächster Karte nicht zurück
  await page.click('#btn-basket');
  await expect(cardNames(page)).toHaveText(['Art. 5 AIG', 'Art. 3 AIG', 'Art. 10 AIG']);
  await page.locator('.bk-item').nth(2).getByRole('button', { name: 'Nach oben schieben' }).click();
  await expect(cardNames(page)).toHaveText(['Art. 5 AIG', 'Art. 10 AIG', 'Art. 3 AIG']);
  await page.locator('.bk-item').first().getByRole('button', { name: 'Karte entfernen' }).click();
  await expect(badge(b)).toHaveText('2');
  await addCard(b, 'art_11');
  await expect(cardNames(page)).toHaveText(['Art. 10 AIG', 'Art. 3 AIG', 'Art. 11 AIG']);
  await page.bringToFront();
  await page.getByRole('button', { name: 'Sammelkorb leeren' }).click();
  await expect(badge(b)).toHaveCount(0);
  await reopen(b);
  await expect(badge(b)).toHaveCount(0);
  for (const l of logs) expect(l.errors).toEqual([]);
});

test('Zwei Tabs: Bibliothek behält alle hinzugefügten Erlasse, Entfernen und Aktualisieren wirken im anderen Tab', async ({ page, context }) => {
  const b = await context.newPage();
  const logs = [await open(page), await open(b)];
  const item = (p, id) => p.locator(`.lib-item[data-work="${id}"]`);
  await importFile(page, project({ works: [localWork('cc-test-1', 'TESTA')] }));
  await expect(item(page, 'cc-test-1')).toBeVisible();
  await expect(item(b, 'cc-test-1')).toBeVisible();
  await importFile(b, project({ works: [localWork('cc-test-2', 'TESTB')] }));
  await expect(item(page, 'cc-test-2')).toBeVisible();
  for (const p of [page, b]) {
    await reopen(p);
    await expect(item(p, 'cc-test-1')).toBeVisible();
    await expect(item(p, 'cc-test-2')).toBeVisible();
  }
  // Der andere Tab zeigt den Erlass offen: Er übernimmt den neuen Stand statt des zwischengespeicherten
  await nav(b, '#/uebersicht?w=cc-test-1');
  await expect(b.locator('.ov-head h1')).toContainText('TESTA');
  await importFile(page, project({ works: [localWork('cc-test-1', 'TESTNEU')] }));
  await expect(b.locator('.ov-head h1')).toContainText('TESTNEU');
  await nav(b, '#/bibliothek');
  await page.bringToFront();
  page.once('dialog', (d) => d.accept());
  await item(page, 'cc-test-1').locator('.btn-remove').click();
  await expect(item(b, 'cc-test-1')).toHaveCount(0);
  await importFile(b, project({ works: [localWork('cc-test-3', 'TESTC')] }));
  await expect(item(page, 'cc-test-3')).toBeVisible();
  await reopen(page);
  await expect(item(page, 'cc-test-1')).toHaveCount(0);
  await expect(item(page, 'cc-test-2')).toBeVisible();
  for (const l of logs) expect(l.errors).toEqual([]);
});

test('Zwei Tabs ohne BroadcastChannel: nichts geht verloren, Entferntes kehrt nicht zurück', async ({ page, context }) => {
  await context.addInitScript(() => { delete window.BroadcastChannel; });
  const b = await context.newPage();
  const logs = [await open(page), await open(b)];
  await addCard(page, 'art_5');
  await addCard(page, 'art_3');
  await addCard(b, 'art_10');
  await expect(badge(b)).toHaveText('3');
  await nav(b, '#/bibliothek');
  await page.bringToFront();
  await nav(page, '#/bibliothek');
  await importFile(page, project({ works: [localWork('cc-test-1', 'TESTA')] }));
  await expect(page.locator('.lib-item[data-work="cc-test-1"]')).toBeVisible();
  await importFile(b, project({ works: [localWork('cc-test-2', 'TESTB')] }));
  await expect(b.locator('.lib-item[data-work="cc-test-1"]')).toBeVisible();
  // Leeren entfernt nur die angezeigten Karten: Dieser Tab zeigt zwei, die dritte kennt er nicht
  await page.click('#btn-basket');
  await expect(page.locator('.bk-item')).toHaveCount(2);
  await page.getByRole('button', { name: 'Sammelkorb leeren' }).click();
  await expect(cardNames(page)).toHaveText(['Art. 10 AIG']);
  await addCard(b, 'art_11');
  await expect(badge(b)).toHaveText('2');
  for (const l of logs) expect(l.errors).toEqual([]);
});

test('Projektdatei in einen gefüllten Sammelkorb laden: Karten kommen dazu, ungültige Einträge werden übersprungen', async ({ page }) => {
  const log = await open(page);
  await addCard(page, 'art_5');
  await nav(page, '#/bibliothek');
  await importFile(page, project({ basket: [] }));
  await expect(page.locator('.toast').last()).toContainText('Projektdatei geladen: 0 Erlasse. Neu im Sammelkorb: 0 Karten.');
  await expect(badge(page)).toHaveText('1');
  const file = project({ basket: [card('c1', 'art_3'), null, 'x', { id: 'c2' }, { ...card('c3', 'art_4'), ui: 5 }, card('c4', 'art_10')] });
  await importFile(page, file);
  await expect(page.locator('.toast', { hasText: 'Neu im Sammelkorb: 2 Karten.' })).toBeVisible();
  await expect(page.locator('.toast-warning')).toContainText('4 ungültige Einträge im Sammelkorb der Projektdatei übersprungen.');
  await expect(badge(page)).toHaveText('3');
  // Dieselbe Datei nochmals: keine Karte doppelt
  await importFile(page, file);
  await expect(page.locator('.toast', { hasText: 'Neu im Sammelkorb: 0 Karten.' })).toHaveCount(2);
  await reopen(page);
  await page.click('#btn-basket');
  await expect(cardNames(page)).toHaveText(['Art. 5 AIG', 'Art. 3 AIG', 'Art. 10 AIG']);
  expect(log.errors).toEqual([]);
});

test('Defekte Einträge im gespeicherten Sammelkorb: Der Sammelkorb öffnet sich, gültige Karten bleiben', async ({ page }) => {
  const log = await open(page);
  await page.evaluate((list) => new Promise((ok, fail) => {
    const r = indexedDB.open('sr-navigator', 1);
    r.onerror = () => fail(r.error);
    r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put(list, 'basket'); tx.oncomplete = () => ok(); };
  }), [null, card('c1', 'art_5'), card(undefined, 'art_3', '169')]);
  await reopen(page);
  await page.click('#btn-basket');
  await expect(cardNames(page)).toHaveText(['Art. 5 AIG', 'Art. 3 AIG']);
  await page.locator('.bk-item').nth(1).getByRole('button', { name: 'Karte entfernen' }).click();
  await expect(cardNames(page)).toHaveText(['Art. 5 AIG']);
  expect(log.errors).toEqual([]);
});

test('Gesperrter Speicher: Der Sammelkorb funktioniert bis zum Schliessen des Tabs und meldet das', async ({ page }) => {
  await page.addInitScript(() => { IDBFactory.prototype.open = () => { throw new DOMException('gesperrt', 'SecurityError'); }; });
  const log = await open(page);
  await addCard(page, 'art_5');
  await expect(page.locator('.toast-error')).toContainText('Sammelkorb liess sich nicht speichern.');
  await addCard(page, 'art_3');
  await expect(badge(page)).toHaveText('2');
  await page.click('#btn-basket');
  await page.locator('.bk-item').first().getByRole('button', { name: 'Karte entfernen' }).click();
  await expect(cardNames(page)).toHaveText(['Art. 3 AIG']);
  expect(log.errors).toEqual([]);
});

test('Eine Karte, die sich nicht speichern liess, wird mit der nächsten nachgeholt', async ({ page }) => {
  const log = await open(page);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = () => { IDBObjectStore.prototype.put = put; throw new DOMException('voll', 'QuotaExceededError'); };
  });
  await addCard(page, 'art_5');
  await expect(page.locator('.toast-error')).toContainText('Sammelkorb liess sich nicht speichern.');
  await addCard(page, 'art_3');
  await expect(badge(page)).toHaveText('2'); // der Zähler steigt erst, wenn gespeichert ist
  await reopen(page);
  await page.click('#btn-basket');
  await expect(cardNames(page)).toHaveText(['Art. 5 AIG', 'Art. 3 AIG']);
  expect(log.errors).toEqual([]);
});

test('Projektdatei mit eingeschleustem Markup: kein fremdes Element, kein fremder Code, auch nach dem Neuladen', async ({ page }) => {
  const work = structuredClone(JSON.parse(readFileSync(join(ROOT, 'data/library.json'), 'utf8')).works['cc-2021-734']);
  const uid = Object.keys(work.units).find((u) => (work.units[u].versions.de || []).some((v) => (v.blocks || []).some((b) => b.t && !b.ty)));
  const bad = '<<x>img src="x" onerror="window.__fremd=1">';
  for (const vs of Object.values(work.units[uid].versions)) for (const v of vs) {
    v.title = bad + (v.title || ''); v.label = bad + (v.label || '');
    for (const b of v.blocks || []) { b.t = bad + (b.t || ''); b.l = bad + (b.l || ''); if (b.html) b.html = bad + b.html; b.fn = [{ n: 1, t: bad }, ...(b.fn || [])]; }
  }
  await open(page, '#/bibliothek', APP_NO_EESV);
  await page.locator('input[type="file"]').setInputFiles({ name: 'projekt.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ kind: 'sr-navigator-project', version: 1, works: [work] })) });
  await expect(page.locator('.lib-item[data-work="cc-2021-734"]')).toBeVisible();
  const check = async () => {
    await expect(page.locator('.blk .txt').first()).toBeVisible();
    expect(await page.evaluate(() => ({ elements: document.querySelectorAll('[onerror], #app img').length, ran: window.__fremd ?? null }))).toEqual({ elements: 0, ran: null });
    await expect(page.locator('.blk .txt').first()).toContainText('onerror='); // als Text sichtbar
  };
  await nav(page, `#/lesen?w=cc-2021-734&u=${uid}`);
  await check();
  await page.reload();
  await page.waitForFunction(() => window.__sr && window.__sr.ready);
  await check();
});

test('Content-Security-Policy: Der Browser führt Code in Attributen und eingefügte Skripte nicht aus', async ({ page }) => {
  await open(page);
  // Zweite Sperre, unabhängig von der Bereinigung: Markup direkt einsetzen und auf die Meldungen des Browsers warten.
  const res = await page.evaluate(() => new Promise((ok) => {
    const blocked = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      if (!e.violatedDirective.startsWith('script-src')) return;
      blocked.push(e.violatedDirective);
      if (blocked.length === 2) ok({ blocked: blocked.sort(), ran: window.__fremd ?? null });
    });
    const host = document.body.appendChild(document.createElement('div'));
    host.innerHTML = '<button onclick="window.__fremd=1">x</button>';
    host.firstChild.click();
    host.appendChild(document.createElement('script')).textContent = 'window.__fremd=2';
    setTimeout(() => ok({ blocked: blocked.sort(), ran: window.__fremd ?? null }), 5000);
  }));
  expect(res).toEqual({ blocked: ['script-src-attr', 'script-src-elem'], ran: null });
});

test('Deep Link mit Erlass im Hash öffnet dieselbe Stelle, auch nach dem Neuladen', async ({ page }) => {
  await open(page, `#/lesen?w=${AIG}`);
  const cb = await changedBlock(page);
  const hash = `#/lesen?w=${AIG}&u=${cb.u}&k=${cb.k}&l=fr`;
  await page.goto(APP + hash);
  await page.waitForFunction(() => window.__sr && window.__sr.ready);
  await expect(page.locator('aside.panel')).toBeVisible();
  await expect(page.locator('.legal-read')).toHaveAttribute('lang', 'fr');
  await page.reload();
  await page.waitForFunction(() => window.__sr && window.__sr.ready);
  await expect(page).toHaveURL(new RegExp(`w=${AIG}.*u=${cb.u}`));
  await expect(page.locator(`.blk[data-k="${cb.k}"].is-sel`)).toBeVisible();
});

test('Tastatur: Bestimmung mit Enter öffnen, Esc schliesst, Fokus sichtbar', async ({ page }) => {
  await open(page, `#/lesen?w=${AIG}&u=art_5`);
  const blk = page.locator('.blk .blk-go').first(); // Schaltfläche neben dem Text; der Block selbst ist kein Bedienelement
  await blk.focus();
  const outline = await blk.evaluate((e) => getComputedStyle(e).outlineStyle + ' ' + getComputedStyle(e).outlineWidth);
  expect(outline).toMatch(/solid 2px/);
  await page.keyboard.press('Enter');
  await expect(page.locator('aside.panel')).toBeVisible();
  await page.locator('aside.panel').press('Escape');
  await expect(page.locator('aside.panel')).toHaveCount(0);
});

test('Anleitung mit echten Beispielen und Info mit Verbindlichkeit, in DE, FR und IT', async ({ page }) => {
  await open(page, `#/anleitung?w=${AIG}`);
  await expect(page.locator('.g-sample[data-kind="base"] .blk')).toBeVisible();
  await expect(page.locator('.g-sample[data-kind="amended"] .mark-code')).toHaveText(/^(AS|ELI) /);
  await expect(page.locator('.g-cite td[lang="fr"]').first()).toHaveText('art. 5, al. 1, let. a, ch. 2, LEI');
  await expect(page.locator('.g-cite td[lang="it"]').first()).toHaveText('art. 5 cpv. 1 lett. a n. 2 LStrI');
  await nav(page, `#/info?w=${AIG}`);
  await expect(page.locator('#info-binding')).toContainText('Art. 15 Abs. 1 PublG, SR 170.512');
  await expect(page.locator('#info-binding')).toContainText('Art. 11 PublG');
  await expect(page.locator('#info-binding')).toContainText('Art. 14 Abs. 1 PublG');
  await expect(page.locator('#info-binding')).toContainText('kein amtliches Produkt');
  await nav(page, `#/info?w=${AIG}&ui=fr`);
  await expect(page.locator('#info-binding')).toContainText('art. 15, al. 1, LPubl');
  await nav(page, `#/info?w=${AIG}&ui=it`);
  await expect(page.locator('#info-binding')).toContainText('art. 15 cpv. 1 LPubb');
  // Hilfe-Symbol je Ansicht
  for (const v of ['bibliothek', 'uebersicht', 'lesen', 'chronik', 'vergleich', 'aktualisieren', 'info']) {
    await nav(page, `#/${v}?w=${AIG}&ui=de`);
    await expect(page.locator('.help-link').first()).toBeVisible();
  }
});

test('«Geändert» nur bei geändertem Wortlaut: AIG, Stand 20250101, IT gleich viele geänderte Einheiten wie DE; keine Scheinschritte', async ({ page }) => {
  await open(page, `#/uebersicht?w=${AIG}`);
  const r = await page.evaluate(() => {
    const d = window.__sr.data();
    const sid = d.stage('20250101') ? '20250101' : d.stages[Math.min(5, d.stages.length - 1)].id;
    const n = (l) => d.changedUnits(sid, l).size;
    const versionsAt = (l) => d.unitOrder.filter((u) => d.versions(u, l).some((v) => v.stage === sid)).length;
    // Chronologie: kein Schritt ohne Änderung des Wortlauts
    const bad = [];
    for (const l of ['de', 'it']) for (const u of d.unitOrder) {
      for (const v of d.versions(u, l)) for (const b of v.blocks || []) {
        const h = d.history(u, l, b.k);
        for (let i = 1; i < h.length; i++) if (h[i].block && h[i - 1].block && h[i].block.t === h[i - 1].block.t && (h[i].block.l || '') === (h[i - 1].block.l || '') && (h[i].block.html || '') === (h[i - 1].block.html || '')) bad.push(`${l} ${u} ${b.k} ${h[i].stage}`);
        break;
      }
    }
    return { sid, de: n('de'), it: n('it'), fr: n('fr'), vDe: versionsAt('de'), vIt: versionsAt('it'), bad: [...new Set(bad)].slice(0, 5) };
  });
  console.log('Stand', r.sid, 'geändert DE/FR/IT', r.de, r.fr, r.it, '| Versionen DE/IT', r.vDe, r.vIt);
  expect(r.it).toBe(r.de);
  expect(r.bad).toEqual([]);
  // Matrix: gleiche Zahl markierter Zellen in der Spalte des Stands, DE und IT
  const col = async (l) => { await nav(page, `#/uebersicht?w=${AIG}&l=${l}`); return page.evaluate((sid) => { const ths = [...document.querySelectorAll('.mx thead th')]; const i = ths.findIndex((th) => th.title && th.title.includes(window.__sr.data().stageLabel(sid))); return [...document.querySelectorAll('.mx tbody tr')].filter((tr) => tr.children[i] && tr.children[i].classList.contains('mx-cell')).length; }, r.sid); };
  expect(await col('it')).toBe(await col('de'));
});

// ------------------------------------------------------------------ Qualität
test('Kein rohes Markup: Die Tests je Erlass decken die ganze Bibliothek ab', async ({ page }) => {
  await open(page, '#/bibliothek');
  expect(await page.evaluate(() => window.__sr.library().map((e) => e.id))).toEqual(EMBEDDED);
});
for (const id of EMBEDDED) {
  test(`Kein rohes Markup in der Oberfläche: alle Einheiten von ${id}`, async ({ page }) => {
    await open(page, '#/bibliothek');
    const bad = [];
    await nav(page, `#/lesen?w=${id}`);
    await page.waitForSelector('.unit-head');
    const units = await page.evaluate(() => window.__sr.data().unitOrder);
    expect(units.length).toBeGreaterThan(5);
    for (const u of units) {
      await page.evaluate((h) => { location.hash = h; }, `#/lesen?w=${id}&u=${u}`);
      const txt = await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r((document.querySelector('.reader') || document.body).innerText + '\n' + (document.querySelector('.toc') || document.body).innerText))));
      const m = /<\/?(?:i|b|sup|sub|br|a|span|p|em|strong|ref|num|authorialNote)\b[^>]*>|&lt;|&gt;|&amp;[a-z]+;/i.exec(txt);
      if (m) bad.push(`${u}: ${m[0]}`);
    }
    expect(bad).toEqual([]);
  });
}

test('Wörterbücher im Browser: keine fehlenden Schlüssel in allen Ansichten und Sprachen', async ({ page }) => {
  await open(page, `#/bibliothek`);
  const views = ['bibliothek', 'uebersicht', 'lesen', 'chronik', 'vergleich', 'aktualisieren', 'anleitung', 'info'];
  for (const ui of ['de', 'fr', 'it']) for (const v of views) {
    await nav(page, `#/${v}?w=${AIG}&ui=${ui}&u=art_5&k=*`);
    const txt = await page.evaluate(() => document.body.innerText + [...document.querySelectorAll('[title],[aria-label],[placeholder]')].map((e) => (e.getAttribute('title') || '') + (e.getAttribute('aria-label') || '') + (e.getAttribute('placeholder') || '')).join(' '));
    expect(txt, `${ui} ${v}`).not.toMatch(/⟦/);
    if (ui === 'de') expect(txt, `${v}: ß in der Oberfläche`).not.toMatch(/ß/);
  }
});
