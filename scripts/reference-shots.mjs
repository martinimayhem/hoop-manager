// Screenshots of the reference sheet (design/reference-v1.html): each sheet's 1366×768 frame, unscaled.
//   node scripts/reference-shots.mjs [--out frames/reference] [sheet ...]
// With no sheet names: every sheet. Sheet names are the viewer's (profile, happiness, report, chat …).

import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const oi = args.indexOf('--out');
const out = oi >= 0 ? args[oi + 1] : 'frames/reference';
const wanted = args.filter((a, i) => !a.startsWith('--') && (oi < 0 || i !== oi + 1));
mkdirSync(out, { recursive: true });

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, headless: true } : { channel: 'chrome', headless: true });
const page = await (await browser.newContext({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: 1 })).newPage();
await page.goto(pathToFileURL(resolve('design/reference-v1.html')).href);
await page.waitForTimeout(800);
const sheets = await page.$$eval('[data-show]', (bs) => bs.map((b) => b.getAttribute('data-show')));
for (const s of wanted.length ? wanted : sheets) {
  await page.click(`[data-show="${s}"]`);
  // The viewer scales each frame to the window: shown at its real size for the picture.
  await page.evaluate((id) => {
    const f = document.getElementById(id);
    f.style.transform = 'none';
    f.style.margin = '0';
  }, s);
  await page.waitForTimeout(150);
  const file = join(out, `${s}.png`);
  await page.locator(`#${s}`).screenshot({ path: file });
  console.log('shot', file);
}
await browser.close();
