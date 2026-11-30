// Contract talks (slice L1 part 4) through the real game, from a mid-season world
// (scripts/make-life-world.ts): the promises, the terms, a proposal below his ask (a counter), the
// assistant's suggestion, then signing. Screenshots to frames/talks.
//   node scripts/talks-shots.mjs [--size 1366x768] [--out frames/talks] [--world frames/life-world.json] [--player <id>]

import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : dflt;
};
const [W, H] = arg('size', '1366x768').split('x').map(Number);
const out = arg('out', 'frames/talks');
const json = readFileSync(arg('world', 'frames/life-world.json'), 'utf8');
mkdirSync(out, { recursive: true });
const world = JSON.parse(json);
const me = world.clubs.find((c) => c.id === world.human.club);
// A player with seasons left and no fresh deal (talks are open to him).
const id = arg('player', me.roster.find((x) => (world.players[x].contract?.years ?? 0) >= 2 && !world.players[x].deal?.signed));

const server = await createServer({ logLevel: 'error', server: { port: 5196, strictPort: false } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, headless: true } : { channel: 'chrome', headless: true });
const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: W <= 1024 })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
let n = 0;
const shot = async (name) => {
  await page.waitForTimeout(300);
  const file = join(out, `${W}x${H}-${String(++n).padStart(2, '0')}-${name}.png`);
  await page.screenshot({ path: file });
  console.log('shot', file);
};
try {
  await page.goto(base);
  await page.evaluate(async (text) => {
    const saves = await import('/src/game/world/saves.ts');
    const store = await import('/src/ui/screens/career/store.ts');
    await saves.writeWorld(store.careerStore, 0, JSON.parse(text));
  }, json);
  await page.goto(`${base}#/career/0/talks/${encodeURIComponent(id)}`);
  await page.locator('.ds-trow').first().waitFor({ timeout: 30000 });
  await page.evaluate(() => document.fonts.ready);
  await shot('promises');
  await page.getByRole('button', { name: 'Agree promises' }).click();
  await page.getByRole('button', { name: /Propose terms/ }).waitFor();
  await shot('terms');
  // Two steps below his ask: his likely answer.
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Less yearly wage' }).click();
  await shot('terms-below');
  await page.getByRole('button', { name: /Propose terms/ }).click();
  await shot('terms-countered');
  await page.getByRole('button', { name: /suggest an offer/i }).click();
  await shot('terms-suggested');
  await page.getByRole('button', { name: /Propose terms/ }).click();
  await shot('signed');
  if (W <= 1100) {
    await page.getByRole('tab', { name: 'Report' }).click().catch(() => {});
    await shot('report-tab');
  }
} finally {
  if (errors.length) console.log('errors:', errors.join('\n'));
  await browser.close();
  await server.close();
}
