// The contract screen, the free agents (each view, Compare), the player page's contract panel and the
// release confirm, through the real screens, from a prepared offseason world
// (scripts/make-offseason-world.ts). Loads the world into career slot 0, then plays the decisions.
//   node scripts/market-shots.mjs [--size 1366x768] [--out frames/market] [--world frames/offseason-world.json]

import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : dflt;
};
const [W, H] = arg('size', '1366x768').split('x').map(Number);
const out = arg('out', 'frames/market');
const worldFile = arg('world', 'frames/offseason-world.json');
mkdirSync(out, { recursive: true });

const server = await createServer({ logLevel: 'error', server: { port: 5199, strictPort: false } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, headless: true } : { channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: W <= 1024 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
let n = 0;
const shot = async (name) => {
  await page.waitForTimeout(250);
  const file = join(out, `${W}x${H}-${String(++n).padStart(2, '0')}-${name}.png`);
  await page.screenshot({ path: file });
  console.log('shot', file);
};
const log = (s) => console.log(`  · ${s}`);

/** Puts a world into career slot 0 through the game's own save code. */
export async function loadWorld(page, base, json) {
  await page.goto(base);
  await page.evaluate(async (text) => {
    const saves = await import('/src/game/world/saves.ts');
    const store = await import('/src/ui/screens/career/store.ts');
    await saves.writeWorld(store.careerStore, 0, JSON.parse(text));
  }, json);
}

try {
  await loadWorld(page, base, readFileSync(worldFile, 'utf8'));
  await page.goto(`${base}#/career/0/home`);
  await page.locator('.cr-side').waitFor({ timeout: 30000 });
  await shot('home-offseason');
  // A "wants a new contract" request first, if one came at the rollover: refuse it.
  if (await page.locator('.ds-msgrow.decision').count()) {
    await shot('decision');
    await page.locator('.ds-msgrow.decision').first().locator('.ds-msg-ic').click(); await page.locator('.ds-reader').getByRole('button', { name: 'Refuse' }).click();
    log('refused a "wants a new contract" request');
  }
  await page.locator('.cr-continue-top').click();
  await page.locator('.mk').waitFor();
  await shot('contracts');
  const rows = page.locator('.mk-table tbody tr');
  log(`contract screen: ${await rows.count()} rows`);
  // Contract talks (slice L1 part 4): promises, terms, the assistant's offer, signed.
  await rows.first().click();
  await page.locator('.mk-offer-btn').click();
  await page.locator('.ds-talks-c').waitFor();
  await shot('talks-promises');
  await page.getByRole('button', { name: 'Agree promises' }).click();
  await page.getByRole('button', { name: /suggest an offer/i }).click();
  await shot('talks-terms');
  await page.getByRole('button', { name: /Propose terms/ }).click();
  await shot('talks-signed');
  await page.getByRole('button', { name: /Done|Walk away/ }).first().click();
  await page.locator('.mk').waitFor();
  // Let the second go, then undo.
  await rows.nth(1).click();
  await page.getByRole('button', { name: 'Let him go' }).click();
  await shot('contracts-let-go');
  await page.getByRole('button', { name: /Undo/ }).click();
  log('let one go and undid it');
  for (const [tab, name] of [
    ['Details', 'contracts-details'],
    ['Compare', 'contracts-compare'],
  ]) {
    await page.locator('.mk-panel').getByRole('tab', { name: tab }).click();
    await shot(name);
  }
  for (const [tab, name] of [
    ['Stats', 'contracts-stats'],
    ['Attributes', 'contracts-attributes'],
    ['Overview', null],
  ]) {
    await page.locator('.mk-controls').getByRole('tab', { name: tab }).click();
    if (name) await shot(name);
  }
  // Continue: the question about undecided players, then the free agents.
  await page.locator('.cr-continue-top').click();
  if (await page.getByRole('alertdialog').count()) {
    await shot('contracts-continue-question');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Continue' }).click();
  }
  await page.locator('.mk').waitFor();
  await page.waitForTimeout(300);
  await shot('freeagents');
  // Affordable shooting guards, sorted by 3P%.
  await page.locator('select[aria-label="Position"]').selectOption('SG');
  await page.locator('.mk-controls').getByRole('tab', { name: 'Stats' }).click();
  const th = page.locator('.mk-table th', { hasText: '3P%' });
  if (await th.count()) await th.click();
  await shot('freeagents-sg-stats-3p');
  await page.locator('.mk-controls').getByRole('tab', { name: 'Attributes' }).click();
  await shot('freeagents-sg-attributes');
  await page.locator('.mk-controls').getByRole('tab', { name: 'Overview' }).click();
  await shot('freeagents-sg-overview');
  await page.locator('.mk-panel').getByRole('tab', { name: 'Compare' }).click();
  await shot('freeagents-compare-1');
  if ((await rows.count()) > 1) {
    await rows.nth(1).click();
    await page.locator('.mk-panel').getByRole('tab', { name: 'Compare' }).click();
    await shot('freeagents-compare-2');
    await page.locator('.mk-panel').getByRole('tab', { name: 'Details' }).click();
    await shot('freeagents-profile');
    await page.locator('.mk-panel').getByRole('tab', { name: 'Offer' }).click();
    await page.locator('.mk-offer-btn').click();
    await page.locator('.ds-talks-c').waitFor();
    await shot('freeagents-talks');
    await page.getByRole('button', { name: 'Walk away' }).click();
    await page.locator('.mk').waitFor();
  }
  await page.locator('.cr-toggle', { hasText: /Won't consider/ }).click();
  await shot('freeagents-wont');
  // Sign n more: Continue offers Auto-fill.
  await page.locator('.cr-continue-top').click();
  if (await page.getByRole('alertdialog').count()) {
    await shot('freeagents-sign-more');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Auto-fill' }).click();
    await page.waitForTimeout(300);
  }
  await page.locator('.cr-continue-top').click();
  await page.locator('.cr-busy').waitFor({ state: 'detached', timeout: 120000 }).catch(() => {});
  await page.locator('.cr-side').waitFor();
  await shot('home-new-season');
  // The player page's contract panel and the release confirm.
  await page.locator('.cr-nav', { hasText: 'Squad' }).click();
  await page.locator('.cr-table .cr-name').nth(3).click();
  await page.locator('.cr-player').waitFor();
  await shot('player-contract');
  await page.getByRole('button', { name: 'Release' }).click();
  await shot('release-confirm');
  await page.getByRole('button', { name: 'Keep him' }).click();
  await page.getByRole('button', { name: 'Offer new contract' }).click();
  await page.locator('.mk').waitFor();
  await shot('contract-any-time');
  if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 6).join(' | '));
} finally {
  await browser.close();
  await server.close();
}
