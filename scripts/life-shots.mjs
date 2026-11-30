// L1's screens through the real game, from a mid-season world (scripts/make-life-world.ts): the
// player page's tabs (Happiness first), for a player with a promise, an unhappy one and a happy one.
//   node scripts/life-shots.mjs [--size 1366x768] [--out frames/life] [--world frames/life-world.json]

import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : dflt;
};
const [W, H] = arg('size', '1366x768').split('x').map(Number);
const out = arg('out', 'frames/life');
const worldFile = arg('world', 'frames/life-world.json');
mkdirSync(out, { recursive: true });

const server = await createServer({ logLevel: 'error', server: { port: 5197, strictPort: false } });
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
const json = readFileSync(worldFile, 'utf8');
const world = JSON.parse(json);
const me = world.clubs.find((c) => c.id === world.human.club);
const players = me.roster.map((id) => world.players[id]);
const withPromise = players.filter((p) => p.life?.promises?.length);
const order = ['very low', 'low', 'okay', 'good', 'superb'];
const saddest = [...players].sort((a, b) => order.indexOf(a.morale) - order.indexOf(b.morale))[0];
const happiest = [...players].sort((a, b) => order.indexOf(b.morale) - order.indexOf(a.morale))[0];

try {
  await page.goto(base);
  await page.evaluate(async (text) => {
    const saves = await import('/src/game/world/saves.ts');
    const store = await import('/src/ui/screens/career/store.ts');
    await saves.writeWorld(store.careerStore, 0, JSON.parse(text));
  }, json);
  const open = async (wp, label, only) => {
    await page.goto(`${base}#/career/0/player/${encodeURIComponent(wp.p.id)}`);
    await page.locator('.cr-player-head').waitFor({ timeout: 30000 });
    await page.evaluate(() => document.fonts.ready);
    for (const tab of only ?? ['Happiness', 'Report', 'Season stats', 'Career', 'Contract', 'Overview']) {
      const t = page.getByRole('tab', { name: tab, exact: true });
      if (!(await t.count())) continue;
      await t.click();
      await shot(`${label}-${tab.toLowerCase().replace(' ', '-')}`);
      if (label !== 'promise' && !only) break;
    }
  };
  for (const wp of withPromise) await open(wp, 'promise');
  await open(saddest, `unhappy-${saddest.morale.replace(' ', '-')}`);
  await open(happiest, `happy-${happiest.morale}`);
  await open(happiest, 'report-mine', ['Report']);
  // Another club's best player: the report on scout ranges.
  const other = world.clubs.find((c) => c.id !== me.id && c.roster.length && c.licence);
  const best = other.roster.map((id) => world.players[id]).sort((a, b) => b.reputation - a.reputation)[0];
  await open(best, 'report-other', ['Report']);
  await page.goto(`${base}#/career/0/squad`);
  await page.locator('.cr-table').waitFor();
  await shot('squad');
  // Part 3: a player asks to talk (Home), the chat he started, then one you start, then a team meeting.
  await page.goto(`${base}#/career/0/home`);
  await page.locator('.ds-inbox').waitFor();
  await shot('home-chat-decision');
  if (await page.locator('.ds-msgrow.decision').count()) {
    await page.locator('.ds-msgrow.decision').first().locator('.ds-msg-ic').click(); await page.locator('.ds-reader').getByRole('button', { name: /Talk to him/ }).click();
    await page.locator('.ds-opt').first().waitFor();
    await shot('chat-his');
    await page.locator('.ds-opt').first().click();
    await shot('chat-his-answered');
  }
  await open(happiest, 'talk', ['Happiness']);
  await page.getByRole('button', { name: /Talk to him/ }).click();
  await page.locator('.ds-opt').first().waitFor();
  await shot('chat-yours-topics');
  await page.locator('.ds-opt', { hasText: 'Praise his form' }).click();
  await shot('chat-yours-praise');
  await page.locator('.ds-opt').first().click();
  await shot('chat-yours-answered');
  await page.goto(`${base}#/career/0/meeting`);
  await page.locator('.ds-people').waitFor();
  await shot('meeting');
  if (await page.locator('.ds-opt.card').count()) {
    await page.locator('.ds-opt.card').first().click();
    await shot('meeting-reactions');
  }
} finally {
  if (errors.length) console.log('errors:', errors.slice(0, 5));
  await browser.close();
  await server.close();
}
