// Barrierefreiheit im Browser: Wortlaut als Text im Accessibility-Baum, Sammelkorb als modaler Dialog, Sprunglink je Ansicht.
import { test, expect } from './pw.mjs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gotoHash } from './helpers.mjs';

const APP = 'file://' + join(resolve(dirname(fileURLToPath(import.meta.url)), '../..'), 'dist/sr-navigator.html');
const AIG = 'cc-2007-758';
const VIEWS = ['bibliothek', 'uebersicht', 'lesen', 'chronik', 'vergleich', 'aktualisieren', 'anleitung', 'info'];

async function open(page, hash) {
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(APP);
  await page.waitForFunction(() => window.__sr && window.__sr.ready);
  await gotoHash(page, hash);
  return errors;
}
/** Accessibility-Baum von Chromium: Text ausserhalb von Schaltflächen und Namen der Schaltflächen im Hauptbereich. */
async function axText(page) {
  const cdp = await page.context().newCDPSession(page);
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const main = nodes.find((n) => n.role && n.role.value === 'main');
  let text = '';
  const buttons = [];
  const walk = (id) => {
    const n = byId.get(id);
    if (!n) return;
    const role = n.role && n.role.value;
    if (!n.ignored && role === 'button') { buttons.push(n.name.value); return; }
    if (!n.ignored && role === 'StaticText') { text += n.name.value; return; }
    for (const c of n.childIds || []) walk(c);
  };
  walk(main.nodeId);
  return { text: text.replace(/\s+/g, ''), buttons };
}
const focusIn = (page, sel) => page.evaluate((s) => !!(document.activeElement && document.activeElement.closest(s)), sel);

for (const ui of ['de', 'fr', 'it']) {
  test(`Vorleseprogramm ${ui.toUpperCase()}: Wortlaut steht als Text ausserhalb von Schaltflächen, je Bestimmung eine Schaltfläche mit Fundstelle`, async ({ page }) => {
    const errors = await open(page, `#/lesen?w=${AIG}&u=art_5&l=${ui}&ui=${ui}`);
    const { want, names } = await page.evaluate((l) => {
      const d = window.__sr.data();
      const blocks = d.version('art_5', l, d.current.id).blocks;
      const plain = (h) => { const e = document.createElement('div'); e.innerHTML = h; return e.textContent.replace(/\s+/g, ''); };
      return { want: blocks.map((b) => plain(b.t)), names: blocks.length };
    }, ui);
    const ax = await axText(page);
    expect(want.length).toBeGreaterThan(5);
    for (const w of want) expect(ax.text).toContain(w);
    const rows = page.locator('.blocks .blk');
    await expect(rows).toHaveCount(names);
    const chron = await rows.locator('.blk-go').evaluateAll((l) => l.map((b) => b.getAttribute('aria-label')));
    expect(chron).toHaveLength(names);
    expect(new Set(chron).size).toBe(names);
    for (const n of chron) { expect(n).toMatch(/^[Aa]rt\. 5.*(AIG|LEI|LStrI): /); expect(ax.buttons).toContain(n); }
    // Fussnoten-Links liegen nicht in einer Schaltfläche
    expect(await page.locator('.blocks .fnref').count()).toBeGreaterThan(0);
    await expect(page.locator('.blocks :is(button, [role="button"]) a')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('Bestimmung: Klick auf Text und Schaltfläche öffnen die Chronologie, Fussnote nicht; Zustand, Fokus und kopierter Text', async ({ page }) => {
  const errors = await open(page, `#/lesen?w=${AIG}&u=art_5`);
  const panel = page.locator('aside.panel');
  const row = page.locator('.blocks .blk').filter({ has: page.locator('.fnref') }).first();
  const go = row.locator('.blk-go');
  await row.locator('.fnref').first().click();
  await expect(panel).toHaveCount(0);
  // Tastatur: Schaltfläche wird mit dem Fokus sichtbar, liegt im Block neben dem Text und verdeckt ihn nicht
  await page.locator('.unit-actions button').last().focus();
  await page.keyboard.press('Tab');
  const first = page.locator('.blocks .blk-go').first();
  await expect(first).toBeFocused();
  await expect(first).toHaveCSS('opacity', '1');
  await expect(first).toHaveCSS('outline-style', 'solid');
  const gap = await page.locator('.blocks .blk').evaluateAll((l) => Math.min(...l.map((e) => e.querySelector('.blk-go').getBoundingClientRect().left - e.querySelector('.txt, .blk-head').getBoundingClientRect().right)));
  expect(gap).toBeGreaterThanOrEqual(0);
  for (const key of ['Enter', 'Space']) {
    await go.focus();
    await expect(go).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press(key);
    await expect(panel).toBeVisible();
    await expect(go).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
  }
  await go.click();
  await expect(panel).toBeVisible();
  await row.locator('.bt').click({ position: { x: 5, y: 5 } }); // zweiter Klick auf dieselbe Bestimmung schliesst
  await expect(panel).toHaveCount(0);
  await row.locator('.bt').click({ position: { x: 5, y: 5 } });
  await expect(panel).toBeVisible();
  // Markierter Text: Wortlaut wie ohne Schaltflächen, auch ohne zusätzliche Leerzeilen
  const [sel, bare] = await page.evaluate(() => {
    const root = document.querySelector('.blocks'), s = getSelection();
    const read = () => { s.selectAllChildren(root); return s.toString(); };
    const withButtons = read();
    for (const b of root.querySelectorAll('.blk-go')) b.style.display = 'none';
    const without = read();
    for (const b of root.querySelectorAll('.blk-go')) b.style.display = '';
    return [withButtons, without];
  });
  expect(sel).toBe(bare);
  expect(sel).toContain(await row.locator('.bt').innerText());
  // Druck: keine Schaltfläche
  await page.emulateMedia({ media: 'print' });
  await expect(go).toBeHidden();
  expect(errors).toEqual([]);
});

test('Sammelkorb: Tab bleibt im Dialog, Esc schliesst immer, Fokus kehrt auf den Knopf zurück, Meldung bleibt bedienbar', async ({ page }) => {
  const errors = await open(page, `#/chronik?w=${AIG}&u=art_5&k=*`);
  for (const name of ['In Sammelkorb (A4)', 'In Sammelkorb (16:9)']) {
    await page.locator('.export-menu > button').click();
    await page.getByRole('menuitem', { name }).click();
  }
  const btn = page.locator('#btn-basket');
  const dlg = page.getByRole('dialog', { name: 'Sammelkorb' });
  const openIt = async () => { await btn.focus(); await page.keyboard.press('Enter'); await expect(dlg).toBeVisible(); };
  const closed = async () => { await expect(dlg).toHaveCount(0); await expect(btn).toBeFocused(); };
  await openIt();
  await expect(dlg.getByRole('button', { name: 'Sammelkorb schliessen' })).toBeFocused();
  for (const key of ['Tab', 'Shift+Tab']) for (let i = 0; i < 12; i++) {
    await page.keyboard.press(key);
    expect(await focusIn(page, '.drawer'), `${key} ${i + 1}`).toBe(true);
  }
  await page.keyboard.press('Escape');
  await closed();
  // Schaltfläche «nach oben» wird nach dem Verschieben deaktiviert und verliert den Fokus: Esc und Tab wirken trotzdem
  await openIt();
  await dlg.locator('.bk-item').nth(1).getByRole('button', { name: /oben/ }).click();
  await page.keyboard.press('Tab');
  expect(await focusIn(page, '.drawer')).toBe(true);
  await dlg.locator('.bk-item').nth(0).getByRole('button', { name: /unten/ }).click();
  await page.keyboard.press('Escape');
  await closed();
  // Tab im selben Augenblick, in dem die Schaltfläche mit dem Fokus deaktiviert wird (der Browser hat den Fokus noch nicht gelöst)
  await openIt();
  const last = dlg.getByRole('button', { name: /leeren/i });
  await last.focus();
  expect(await last.evaluate((b) => {
    b.disabled = true;
    const e = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    b.parentElement.dispatchEvent(e);
    b.disabled = false;
    return e.defaultPrevented && !!document.activeElement.closest('.drawer');
  })).toBe(true);
  await page.keyboard.press('Escape');
  await closed();
  // PDF: Die Meldung steht nicht im gesperrten Teil der Seite und lässt sich schliessen; der Sammelkorb bleibt offen
  await openIt();
  await Promise.all([page.waitForEvent('download'), page.click('#btn-basket-pdf')]);
  const toast = page.locator('.toast-success').last();
  await expect(toast).toContainText('PDF');
  expect(await toast.evaluate((e) => !!e.closest('[inert]'))).toBe(false);
  await toast.getByRole('button').click();
  await expect(dlg).toBeVisible();
  await page.keyboard.press('Escape');
  await closed();
  // Klick auf den Hintergrund, Schliessen-Kreuz, leerer Sammelkorb
  await openIt();
  await page.mouse.click(200, 400);
  await closed();
  await openIt();
  await dlg.getByRole('button', { name: /leeren/i }).click();
  await expect(dlg.locator('.bk-item')).toHaveCount(0);
  await page.keyboard.press('Tab');
  expect(await focusIn(page, '.drawer')).toBe(true);
  await dlg.getByRole('button', { name: 'Sammelkorb schliessen' }).click();
  await closed();
  expect(errors).toEqual([]);
});

test('Sprunglink «Zum Inhalt»: setzt in jeder Ansicht den Fokus auf #main, die Adresse bleibt', async ({ page }) => {
  const errors = await open(page, `#/lesen?w=${AIG}`);
  for (const v of VIEWS) {
    await gotoHash(page, `#/${v}?w=${AIG}`);
    await expect(page.locator('main'), v).toHaveCount(1);
    const hash = await page.evaluate(() => location.hash);
    await page.locator('a.skip').focus();
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => document.activeElement.id), v).toBe('main');
    expect(await page.evaluate(() => location.hash), v).toBe(hash);
    await expect(page.locator('.views [aria-current="page"]')).toHaveAttribute('href', new RegExp(`^#/${v}`));
  }
  expect(errors).toEqual([]);
});
