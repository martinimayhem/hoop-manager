// Screenshots of the design-system gallery (?gallery, slice L1 part 0) at the four sizes, and a check
// that nothing on it scrolls or is cut off.
//   node scripts/gallery-shots.mjs [--out frames/gallery]

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const oi = process.argv.indexOf('--out');
const out = oi >= 0 ? process.argv[oi + 1] : 'frames/gallery';
mkdirSync(out, { recursive: true });
const server = await createServer({ logLevel: 'error', server: { port: 5198, strictPort: false } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, headless: true } : { channel: 'chrome', headless: true });
let bad = 0;
for (const [W, H] of [
  [1366, 768],
  [1920, 1080],
  [1024, 768],
  [768, 1024],
]) {
  const page = await (await browser.newContext({ viewport: { width: W, height: H }, hasTouch: W <= 1024 })).newPage();
  await page.goto(`${base}?gallery`);
  await page.waitForSelector('.ds-gallery');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const over = await page.evaluate(() =>
    [...document.querySelectorAll('.ds-gallery *')]
      .filter((e) => e.scrollHeight > e.clientHeight + 1 && getComputedStyle(e).overflowY !== 'visible')
      .map((e) => e.className),
  );
  if (over.length) {
    bad++;
    console.log(`${W}x${H}: cut off or scrolling:`, over.slice(0, 6));
  }
  const file = join(out, `${W}x${H}.png`);
  await page.screenshot({ path: file });
  console.log('shot', file);
}
await browser.close();
await server.close();
process.exit(bad ? 1 : 0);
