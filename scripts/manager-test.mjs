// The manager test (CLAUDE.md, GAME_FLOW §6.0) for contracts and free agents, played through the real
// screens from a prepared offseason (scripts/make-offseason-world.ts): every decision the W2b round-2
// brief lists, with what the screen showed logged and a screenshot per step.
//   node scripts/manager-test.mjs [--size 1366x768] [--out frames/manager-test]

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : dflt;
};
const [W, H] = arg('size', '1366x768').split('x').map(Number);
const out = arg('out', 'frames/manager-test');
mkdirSync(out, { recursive: true });

const server = await createServer({ logLevel: 'error', server: { port: 5198, strictPort: false } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, headless: true } : { channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: W <= 1024 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const lines = [];
const log = (s) => {
  console.log(s);
  lines.push(s);
};
let n = 0;
const shot = async (name) => {
  await page.waitForTimeout(250);
  const file = join(out, `${String(++n).padStart(2, '0')}-${name}.png`);
  await page.screenshot({ path: file });
  log(`    [shot ${file}]`);
};
const text = async (sel) => ((await page.locator(sel).first().textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ').trim();
const idle = async () => {
  await page.waitForTimeout(200);
  await page.locator('.cr-busy').waitFor({ state: 'detached', timeout: 600000 }).catch(() => {});
};
const panel = () => text('.mk-panel');
const strip = () => text('.mk-strip');
const rows = page.locator('.mk-table tbody tr');

try {
  await page.goto(base);
  await page.evaluate(async (t) => {
    const saves = await import('/src/game/world/saves.ts');
    const store = await import('/src/ui/screens/career/store.ts');
    await saves.writeWorld(store.careerStore, 0, JSON.parse(t));
  }, readFileSync(arg('world', 'frames/offseason-world.json'), 'utf8'));
  await page.goto(`${base}#/career/0/home`);
  await page.locator('.cr-side').waitFor({ timeout: 30000 });

  // ---- Refuse a "wants a new contract" request ----
  log('\n## A "wants a new contract" request');
  const req = page.locator('.ds-msgrow.decision').first();
  let refusedName = null;
  if (await req.count()) {
    log(`  inbox: ${await text('.ds-msgrow.decision')}`);
    log(`  top bar Continue: "${await text('.cr-continue-top')}"`);
    await shot('request');
    refusedName = (await req.locator('.cr-link').first().textContent())?.trim() ?? null;
    await req.locator('.ds-msg-ic').click();
    await page.locator('.ds-reader').getByRole('button', { name: 'Refuse' }).click();
    log(`  refused ${refusedName}; Continue now: "${await text('.cr-continue-top')}"`);
  } else log('  no request at this rollover');

  // Contract talks (slice L1 part 4): opens them from the list's panel, logs what the screen shows, agrees the promises.
  const talksOpen = async (who) => {
    await page.locator('.mk-offer-btn').click();
    await page.locator('.ds-talks-c').waitFor();
    log(`  talks with ${who}: ${(await text('.ds-grid.talks > .ds-stack')).slice(0, 400)}`);
    log(`    promises: ${(await text('.ds-talks-c .ds-panel-b')).slice(0, 400)}`);
    await page.getByRole('button', { name: 'Agree promises' }).click();
    await page.getByRole('button', { name: /Propose terms/ }).waitFor();
    log(`    terms: ${(await text('.ds-talks-c .ds-panel-b')).slice(0, 500)}`);
    log(`    footer: ${await text('.ds-talks-c .ds-panel-f')}`);
  };
  const talksEnd = async () => {
    const done = page.getByRole('button', { name: 'Done' });
    if (await done.count()) await done.click();
    else await page.getByRole('button', { name: 'Walk away' }).click();
    await page.locator('.mk').waitFor();
  };

  // ---- End of season: the contract screen ----
  log('\n## End of season: contracts');
  await page.locator('.cr-continue-top').click();
  await page.locator('.mk').waitFor();
  log(`  strip: ${await strip()}`);
  log(`  top bar Continue: "${await text('.cr-continue-top')}"`);
  const count = await rows.count();
  for (let i = 0; i < count; i++) {
    await rows.nth(i).click();
    log(`  row ${i + 1}: ${await text(`.mk-table tbody tr:nth-child(${i + 1})`)}`);
    log(`     panel: ${(await panel()).slice(0, 400)}`);
  }
  await shot('contracts');
  // Keep two: the two best by minutes, at their demand.
  const kept = [];
  for (const i of [3, 1]) {
    if (i >= count) continue;
    await rows.nth(i).click();
    const who = (await rows.nth(i).locator('.cr-link').first().textContent())?.trim();
    await talksOpen(who);
    await page.getByRole('button', { name: /suggest an offer/i }).click();
    log(`    suggested: ${(await text('.ds-talks-c .ds-panel-b')).slice(0, 300)}`);
    await page.getByRole('button', { name: /Propose terms/ }).click();
    log(`    → ${(await text('.ds-talks-c .ds-panel-b')).slice(0, 300)}`);
    await shot(`talks-${kept.length + 1}`);
    await talksEnd();
    log(`  status "${await text(`.mk-table tbody tr:nth-child(${i + 1}) .mk-status`)}"`);
    kept.push(who);
  }
  log(`  strip after: ${await strip()}`);
  await shot('kept-two');
  // Let one go, then undo it.
  await rows.nth(2).click();
  await page.getByRole('button', { name: 'Let him go' }).click();
  log(`  let go: status "${await text('.mk-table tbody tr:nth-child(3) .mk-status')}", strip ${await text('.mk-state')}`);
  await shot('let-go');
  await page.getByRole('button', { name: /Undo/ }).click();
  log(`  undone: status "${await text('.mk-table tbody tr:nth-child(3) .mk-status')}"`);
  // Lower an offer until he says no, and send it.
  await rows.nth(0).click();
  await talksOpen((await rows.nth(0).locator('.cr-link').first().textContent())?.trim());
  for (let i = 0; i < 3; i++) if (await page.getByRole('button', { name: 'Less yearly wage' }).isEnabled()) await page.getByRole('button', { name: 'Less yearly wage' }).click();
  log(`  lowered: likely answer "${await text('.ds-talks-c .ds-answer')}"`);
  await page.getByRole('button', { name: /Propose terms/ }).click();
  log(`  sent: his words "${await text('.ds-quote')}", ${await page.locator('.ds-pat').getAttribute('aria-label')}`);
  await shot('countered');
  await talksEnd();
  await page.locator('.mk-panel').getByRole('tab', { name: 'Compare' }).click();
  log(`  compare: ${await text('.mk-panel .mk-compare-body')}`);
  await page.locator('.mk-panel').getByRole('tab', { name: 'Details' }).click();
  log(`  details: ${(await text('.mk-panel .mk-details-body')).slice(0, 300)}`);
  // Continue: asked once about the undecided.
  await page.locator('.cr-continue-top').click();
  await page.waitForTimeout(300);
  log(`  Continue asks: "${await text('[role="alertdialog"]')}"`);
  await shot('undecided-question');
  await page.getByRole('alertdialog').getByRole('button', { name: /^Continue$/ }).click();

  // ---- Free agents: affordable shooting guards by 3P%, compare two with your starter, sign the better ----
  log('\n## Free agents');
  await page.locator('.mk').waitFor();
  await page.waitForTimeout(400);
  log(`  strip: ${await strip()}`);
  log(`  controls: ${await text('.mk-controls')}`);
  await page.locator('select[aria-label="Position"]').selectOption('SG');
  await page.locator('.mk-controls').getByRole('tab', { name: 'Stats' }).click();
  const th = page.locator('.mk-table th', { hasText: '3P%' });
  for (let i = 0; i < 3 && (await th.getAttribute('aria-sort')) !== 'descending'; i++) await th.click();
  log(`  3P% header aria-sort: ${await th.getAttribute('aria-sort')}`);
  const fa = await rows.count();
  for (let i = 0; i < Math.min(fa, 6); i++) log(`  ${await text(`.mk-table tbody tr:nth-child(${i + 1})`)}`);
  await shot('fa-sg-by-3p');
  await page.locator('.mk-controls').getByRole('tab', { name: 'Overview' }).click();
  for (let i = 0; i < Math.min(fa, 3); i++) log(`  overview ${i + 1}: ${await text(`.mk-table tbody tr:nth-child(${i + 1})`)}`);
  await page.locator('.mk-controls').getByRole('tab', { name: 'Stats' }).click();
  const cands = [];
  for (let i = 0; i < Math.min(fa, 2); i++) {
    await rows.nth(i).click();
    await page.locator('.mk-panel').getByRole('tab', { name: 'Compare' }).click();
    const c = await text('.mk-panel .mk-compare-body');
    log(`  compare ${i + 1}: ${c}`);
    await shot(`fa-compare-${i + 1}`);
    await page.locator('.mk-panel').getByRole('tab', { name: 'Details' }).click();
    log(`  details ${i + 1}: ${(await text('.mk-panel .mk-details-body')).slice(0, 300)}`);
    await page.locator('.mk-panel').getByRole('tab', { name: 'Offer' }).click();
    log(`  offer ${i + 1}: ${(await panel()).slice(0, 300)}`);
    cands.push({ i, ovr: Number((c.match(/Overall\s*(\d+)/) ?? [])[1] ?? 0) });
  }
  // The better one: the higher overall (middle of the range) of the two.
  const best = cands.sort((a, b) => b.ovr - a.ovr)[0];
  if (best) {
    await rows.nth(best.i).click();
    await page.locator('.mk-panel').getByRole('tab', { name: 'Offer' }).click();
    const who = (await rows.nth(best.i).locator('.cr-link').first().textContent())?.trim();
    await talksOpen(who);
    await page.getByRole('button', { name: /suggest an offer/i }).click();
    await page.getByRole('button', { name: /Propose terms/ }).click();
    log(`  signed? ${who}: "${(await text('.ds-talks-c .ds-panel-b')).slice(0, 200)}"`);
    await shot('fa-signed');
    await talksEnd();
    log(`  strip ${await strip()}`);
  }
  await page.locator('.cr-toggle', { hasText: /Won't consider/ }).click();
  log(`  with who won't consider you: ${await rows.count()} rows on this page`);
  if (/Sign \d+ more/.test(await text('.cr-continue-top'))) {
    log(`  Continue: "${await text('.cr-continue-top')}"`);
    await page.locator('.cr-continue-top').click();
    log(`  asks: "${await text('[role="alertdialog"]')}"`);
    await page.getByRole('alertdialog').getByRole('button', { name: 'Auto-fill' }).click();
    await page.waitForTimeout(300);
  }
  log(`  Continue: "${await text('.cr-continue-top')}"`);
  await page.locator('.cr-continue-top').click();
  await idle();
  await page.locator('.cr-side').waitFor();

  // ---- Mid-season: release a player and see the cost next season ----
  log('\n## Mid-season: release');
  for (let i = 0; i < 400 && !(await page.evaluate(() => /Feb|Mar/.test(document.querySelector('.cr-top-date')?.textContent ?? ''))); i++) {
    if (await page.locator('.ds-msgrow.decision').count()) {
      log(`  request mid-season: ${await text('.ds-msgrow.decision')}`);
      await shot('request-midseason');
      await page.locator('.ds-msgrow.decision').first().locator('.ds-msg-ic').click(); await page.locator('.ds-reader').getByRole('button', { name: 'Refuse' }).click();
      continue;
    }
    if (await page.locator('.prep-screen').count()) {
      await page.getByRole('button', { name: /^Simulate$/ }).click();
      await page.locator('.res').waitFor({ timeout: 60000 });
      await idle();
      await page.locator('.tb-back').click();
    } else if (await page.locator('.cr-moment').count()) await page.locator('.cr-moment .cr-start').click();
    else await page.locator('.cr-continue-top').click();
    await idle();
  }
  log(`  date: ${await text('.cr-top-date')}`);
  await page.locator('.cr-nav', { hasText: 'Squad' }).click();
  await page.waitForTimeout(300);
  // The squad's Contract end column: release someone with 2+ seasons left.
  const squadRows = page.locator('.cr-table tbody tr');
  let target = null;
  for (let i = 0; i < (await squadRows.count()); i++) {
    const t = await text(`.cr-table tbody tr:nth-child(${i + 1})`);
    if (/\d{4} · [2-9] left/.test(t)) {
      target = i;
      log(`  squad row: ${t}`);
      break;
    }
  }
  // What the next season looks like before: the contract screen's strip (talks at any time).
  await squadRows.nth(target ?? 0).locator('.cr-name').click();
  await page.locator('.cr-player').waitFor();
  log(`  player page contract: ${await text('.cr-player .cr-card:has(h2:text("Contract"))')}`);
  await page.getByRole('button', { name: 'Offer new contract' }).click();
  await page.locator('.mk').waitFor();
  const before = await strip();
  log(`  before: ${before}`);
  log(`  talks: ${(await panel()).slice(0, 300)}`);
  await shot('talks-any-time');
  await page.goBack();
  await page.locator('.cr-player').waitFor();
  await shot('player-contract');
  await page.getByRole('button', { name: 'Release' }).click();
  log(`  confirm: "${await text('[role="alertdialog"]')}"`);
  await shot('release-confirm');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Release him' }).click();
  await page.waitForTimeout(400);
  log(`  top bar after: ${await text('.cr-top-money')}`);
  await page.locator('.cr-table .cr-name').first().click();
  await page.getByRole('button', { name: 'Offer new contract' }).click();
  await page.locator('.mk').waitFor();
  log(`  after: ${await strip()}`);
  await shot('after-release');
  await page.locator('.cr-nav', { hasText: 'Club' }).click();
  await page.waitForTimeout(300);
  log(`  club payroll: ${(await text('.cr-main')).slice(0, 500)}`);
  await shot('club-after-release');
  if (refusedName) {
    log(`\n## ${refusedName} after his request was refused`);
    const link = page.locator('.cr-nav', { hasText: 'Squad' });
    await link.click();
    const row = page.locator('.cr-table .cr-name', { hasText: refusedName });
    if (await row.count()) {
      await row.first().click();
      await page.getByRole('button', { name: 'Offer new contract' }).click();
      await page.locator('.mk').waitFor();
      log(`  his panel: ${(await panel()).slice(0, 400)}`);
      await shot('refused-player-talks');
    }
  }
  if (errors.length) log(`PAGE ERRORS: ${errors.slice(0, 6).join(' | ')}`);
} catch (e) {
  log(`STOPPED: ${e.message.split('\n')[0]}`);
  await shot('stopped');
} finally {
  writeFileSync(join(out, 'log.txt'), lines.join('\n'));
  await browser.close();
  await server.close();
}
