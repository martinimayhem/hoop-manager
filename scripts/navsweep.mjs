// The navigation sweep (GAME_FLOW §6.1b rules 9–14): visits every screen and fails if Back is missing
// or not in its place, if the browser's back (or Escape, or a reload) doesn't do what it should, if a
// screen has no way out, if a Continue-stop screen has a second Continue on the page, or if any button,
// sidebar item or name link leads nowhere. On every screen, at every size, it clicks every visible
// button and name link once, each from the same starting state (the career is put back between
// clicks). Plays the real app headlessly in your installed Chrome (CHROME_PATH for another Chromium).
// The four sizes run side by side. Between clicks a screen is reset without reloading the page: a link
// is undone with the browser's back; anything else opens the screen afresh (the main menu and back,
// with a clean copy of the career), and the saved career is put back only when a click saved it. The
// sidebar, the main-menu button and Simulate ahead are the same on every screen: clicked once a size.
//
//   node scripts/navsweep.mjs [--size 1366x650] [--no-buttons] [--only <screen-name-part>]

import { existsSync, readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : dflt;
};
const SIZES = (arg('size', null) ? [arg('size')] : ['1366x650', '1920x1080', '1024x768', '768x1024']).map((s) => s.split('x').map(Number));
const BUTTONS = !process.argv.includes('--no-buttons');
const ONLY = arg('only', null);

const server = await createServer({ logLevel: 'error', server: { port: 5193, strictPort: false } });
await server.listen();
const base = server.resolvedUrls.local[0].replace(/\/$/, '');
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, headless: true } : { channel: 'chrome', headless: true });

const T0 = Date.now();
const pages = new Map();
const backRef = {};
const fails = [];
let checks = 0;
let clicks = 0;
const fail = (size, what) => fails.push(`${size}: ${what}`);
const hash = (page) => page.evaluate(() => location.hash || '#/');
const wait = (page, ms = 250) => page.waitForTimeout(ms);
/**
 * Waits until the page has stopped changing: two frames drawn (React shows a click's result in the
 * same frame), then nothing for 50 ms; at most `max` ms.
 */
const settle = (page, max = 2000) =>
  page.evaluate(
    (max) =>
      new Promise((done) => {
        let t = 0;
        let ob = null;
        const end = () => {
          ob?.disconnect();
          clearTimeout(t);
          done();
        };
        const quiet = () => {
          clearTimeout(t);
          t = setTimeout(end, 50);
        };
        ob = new MutationObserver(quiet);
        ob.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
        requestAnimationFrame(() => requestAnimationFrame(quiet));
        setTimeout(end, max);
      }),
    max,
  );

/** The prepared offseason world (scripts/make-offseason-world.ts): a career with expiring contracts. */
const WORLD_FILE = 'frames/offseason-world.json';
if (!existsSync(WORLD_FILE)) execSync(`npx tsx scripts/make-offseason-world.ts ${WORLD_FILE} 7`, { stdio: 'inherit' });
const OFFSEASON = readFileSync(WORLD_FILE, 'utf8');

/** Plays the match on screen to its end (the dev hook the match screen leaves on window). */
async function playToEnd(page) {
  await page.evaluate(() => {
    const m = window.__liveMatch;
    for (let i = 0; i < 3_000_000 && m.phase !== 'final'; i++) {
      m.tick(0.25);
      if (m.phase === 'break' || m.phase === 'timeout') m.resume();
      if (m.phase === 'clutch') while (m.clutch) m.submitClutch(m.clutch.pending[0], null);
      if (m.phase === 'argue') m.letItGo();
    }
  });
  await wait(page, 600);
}

/** Back's place on this screen: the first button of the top bar. */
async function backBox(page) {
  return page.evaluate(() => {
    const bar = document.querySelector('.tb');
    if (!bar) return null;
    const first = bar.querySelector('button');
    const b = first?.getBoundingClientRect();
    return { first: first?.classList.contains('tb-back') ?? false, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), disabled: first.disabled, label: first.getAttribute('aria-label') };
  });
}

// The career in slot 0 is copied to a spare slot before a screen's buttons are clicked, and put back
// before each click, so every click starts from the same career.
const SPARE = 9;
const snapshot = (page) =>
  page.evaluate(async (spare) => {
    const { careerStore } = await import('/src/ui/screens/career/store.ts');
    const b = await careerStore.get(0);
    if (b) await careerStore.put(spare, b);
    window.__snapBlob = b;
  }, SPARE);
/** Puts the saved career back from the copy in memory (after a reload, from the spare slot). */
const putBack = (page) =>
  page.evaluate(async () => {
    if (!window.__snapBlob) return false;
    const { careerStore } = await import('/src/ui/screens/career/store.ts');
    await careerStore.put(0, window.__snapBlob);
    window.__saves = 0;
    return true;
  });
const restore = (page) =>
  page.evaluate(async (spare) => {
    const { careerStore } = await import('/src/ui/screens/career/store.ts');
    const [a, b] = await Promise.all([careerStore.get(0), careerStore.get(spare)]);
    if (!b) return false;
    const same = a && a.length === b.length && a.every((x, i) => x === b[i]);
    if (!same) await careerStore.put(0, b);
    return !same;
  }, SPARE);
/** Counts the career's saves from now on (a reload starts the count again). */
const watchSaves = (page) =>
  page.evaluate(async () => {
    const { careerStore } = await import('/src/ui/screens/career/store.ts');
    window.__saves = 0;
    if (careerStore.__watched) return;
    const put = careerStore.put.bind(careerStore);
    careerStore.put = (...a) => {
      window.__saves++;
      return put(...a);
    };
    careerStore.__watched = true;
  });
const savedSince = (page) => page.evaluate(() => window.__saves ?? 1);

/** Puts the prepared offseason world into career slot 0 through the game's own save code. */
async function loadOffseason(page) {
  await page.goto(`${base}/`);
  await page.evaluate(async (text) => {
    const saves = await import('/src/game/world/saves.ts');
    const store = await import('/src/ui/screens/career/store.ts');
    await saves.writeWorld(store.careerStore, 0, JSON.parse(text));
  }, OFFSEASON);
}

async function run(w, h, part) {
  const size = `${w}x${h}`;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: w <= 1024 });
  const page = await ctx.newPage();
  pages.set(`${size} ${part}`, page);
  let errorsOn = null;
  page.on('pageerror', (e) => fail(size, `page error${errorsOn ? ` on ${errorsOn}` : ''}: ${e.message}`));
  const sharedDone = new Set();

  /** A fresh load of a screen (a hash-only change would keep the screen's state). */
  const fresh = async (url) => {
    await page.goto('about:blank');
    await page.goto(`${base}/${url}`);
    await page.locator('.tb, .mm').first().waitFor({ timeout: 30000 }).catch(() => {});
    await settle(page);
  };
  /** What the screen holds now: its buttons' names (in any order) and its address. */
  const labels = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('button')]
        .filter((b) => b.offsetParent !== null)
        .map((b) => (b.getAttribute('aria-label') || b.innerText || '').trim())
        .sort()
        .join('\n'),
    );

  /**
   * Clicks every visible button and name link on this screen once, each from the screen's starting
   * state: fails when a click can't happen, changes nothing, or a link leads to no page.
   */
  async function sweepButtons(name, at = null) {
    if (!BUTTONS || (ONLY && !name.includes(ONLY))) return;
    const t0 = Date.now();
    if (at) await fresh(at);
    const url = await hash(page);
    if (/\/(match|result|keymoments|prep)$/.test(url)) return; // live moments: their state is in memory only
    const career = url.includes('/career/');
    const slot = career ? Number(url.split('/')[2]) : null;
    if (career) await snapshot(page);
    errorsOn = name;
    /** A full reload of the screen, the saved career put back first. */
    // What the screen remembers in the browser (its view, its sort) is put back too: a click on a view
    // tab would otherwise open every later reset in that view.
    const cleanLS = await page.evaluate(() => JSON.stringify({ ...localStorage }));
    const putLS = () =>
      page.evaluate((s) => {
        localStorage.clear();
        for (const [k, v] of Object.entries(JSON.parse(s))) localStorage.setItem(k, v);
      }, cleanLS);
    const hard = async () => {
      if (career) await restore(page);
      await putLS();
      await fresh(url);
      if (career) {
        await watchSaves(page);
        await page.evaluate(() => (window.__cleanWorld = structuredClone(window.__careerWorld)));
      }
    };
    /**
     * The screen as a fresh load shows it, without reloading: out to the main menu and back in, with a
     * clean copy of the career (history index 0, as after a load). A save is undone in the store too.
     */
    const soft = async () => {
      if (!career) return false;
      if (await savedSince(page)) {
        if (!(await putBack(page))) await restore(page);
        await page.evaluate(() => (window.__saves = 0));
      }
      await putLS();
      await page.evaluate(
        ({ url, slot }) => {
          const to = (path) => {
            history.replaceState({ idx: 0, path }, '', `#${path}`);
            window.dispatchEvent(new PopStateEvent('popstate'));
          };
          to('/');
          window.__careerWorlds.set(slot, structuredClone(window.__cleanWorld));
          return new Promise((r) => requestAnimationFrame(() => r(to(url.replace(/^#/, '')))));
        },
        { url, slot },
      );
      await page.locator('.tb').first().waitFor({ timeout: 10000 }).catch(() => {});
      // Done as soon as the screen is back as it started (lists fit in a frame or two); else settled.
      let ok = false;
      if (start !== null) {
        for (let k = 0; k < 20 && !ok; k++) {
          ok = (await hash(page)) === url && (await labels()) === start;
          if (!ok) await wait(page, 50);
        }
      } else {
        await settle(page);
        ok = (await hash(page)) === url;
      }
      if (!ok && process.env.NAV_DEBUG) {
        const now = await labels();
        const a = new Set(start.split('\n'));
        const b = new Set(now.split('\n'));
        console.log('   soft failed', name, await hash(page), '| gone:', [...a].filter((x) => !b.has(x)).slice(0, 4), '| new:', [...b].filter((x) => !a.has(x)).slice(0, 4));
      }
      return ok;
    };
    // The screen's starting state: a career screen opened afresh from the career as it is now.
    let start = null;
    if (career) {
      await watchSaves(page);
      await page.evaluate(() => (window.__cleanWorld = structuredClone(window.__careerWorld)));
    }
    if (!(await soft())) await hard();
    start = await labels();
    const n = await page.locator('button:visible').count();
    let dirty = false;
    let retries = 0;
    let screenClicks = 0;
    for (let i = 0; i < n; i++) {
      try {
        if (dirty) {
          if (!(await soft())) await hard();
          dirty = false;
        }
        const btn = page.locator('button:visible').nth(i);
        if (!(await btn.count())) {
          dirty = true;
          continue;
        }
        // A button that left the page between counting and reading it: the screen is reloaded.
        const info = await btn.evaluate((b) => ({
          text: (b.getAttribute('aria-label') || b.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40),
          link: b.dataset.link ?? null,
          disabled: b.disabled,
          // The same on every screen: the sidebar, the main-menu button, Simulate ahead.
          shared: !!b.closest('.cr-side') || b.classList.contains('tb-menu') || b.classList.contains('cr-sim-end'),
          // Already the chosen option or the open tab: choosing it again rightly changes nothing.
          current: b.getAttribute('aria-current') === 'page' || b.classList.contains('here') || b.classList.contains('on') || b.classList.contains('active') || b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-selected') === 'true' || b.getAttribute('aria-checked') === 'true',
        }), null, { timeout: 3000 }).catch(() => null);
        if (!info) {
          dirty = true;
          i--;
          if (++retries > 3) throw new Error(`button ${i + 1} keeps leaving the page`);
          continue;
        }
        retries = 0;
        if (info.disabled || info.current) continue;
        if (info.shared) {
          if (sharedDone.has(info.text)) continue;
          sharedDone.add(info.text);
        }
        const before = await page.evaluate(() => location.hash + '|' + document.body.innerHTML);
        let clicked = true;
        // Generous: with eight browsers at work a button can take a while to be ready.
        await btn.click({ timeout: 10000 }).catch(() => (clicked = false));
        await settle(page);
        // A click that started a run (a moment's "Simulate to the end of the season"): wait for it to end,
        // however long a loaded machine takes, or its saves land after the reset and the walk goes on
        // from the season's end.
        if (await page.locator('.cr-busy').count()) await page.locator('.cr-busy').waitFor({ state: 'detached', timeout: 600000 }).catch(() => {});
        const now = await hash(page);
        const after = await page.evaluate(() => location.hash + '|' + document.body.innerHTML);
        checks++;
        clicks++;
        screenClicks++;
        const what = info.link ? `${info.link} link "${info.text}"` : `button "${info.text}"`;
        if (!clicked) {
          fail(size, `${name}: ${what} can't be clicked`);
          if (process.env.NAV_DEBUG) await page.screenshot({ path: `frames/navsweep-noclick-${size}-${screenClicks}.png` });
        }
        else if (before === after) fail(size, `${name}: ${what} does nothing`);
        else if (info.link) {
          // A name link opens its page: a new address, a top bar, and not "not found".
          const text = await page.evaluate(() => document.body.innerText);
          if (now === url) fail(size, `${name}: ${what} did not open a page`);
          else if (/not found/i.test(text) || !(await page.locator('.tb').count())) fail(size, `${name}: ${what} led to ${now}, which shows nothing`);
        }
        if (clicked && info.link && now !== url) {
          // A link only moves: the browser's back undoes it.
          await page.goBack();
          await settle(page);
          if ((await hash(page)) !== url || (await labels()) !== start) dirty = true;
        } else dirty = before !== after;
        if (career && !dirty && (await savedSince(page))) dirty = true;
      } catch (e) {
        fail(size, `${name}: button ${i}: ${e.message.split('\n')[0]}`);
        dirty = true;
      }
    }
    // Leave the screen as it was, for the journey to go on. A save still being written when the last
    // click was undone could land later: wait for it, then compare the whole save and put it back.
    await wait(page, 300);
    if (career) await restore(page);
    if (!(await soft())) await hard();
    errorsOn = null;
    console.log(`  ${size}  ${name}: ${screenClicks} clicks, ${Math.round((Date.now() - t0) / 1000)} s`);
  }

  /** Checks the screen now open: top bar and Back in place, no "coming soon", one Continue; then its buttons. */
  async function screen(name, { menu = false, buttons = true, stop = false } = {}) {
    await wait(page);
    checks++;
    const text = await page.evaluate(() => document.body.innerText);
    if (/coming soon/i.test(text)) fail(size, `${name}: says "coming soon"`);
    const b = await backBox(page);
    if (menu) {
      if (b) fail(size, `${name}: the main menu has a top bar`);
    } else if (!b) fail(size, `${name}: no top bar`);
    else {
      if (!b.first) fail(size, `${name}: Back is not the first button of the top bar`);
      // Back in the same place on every screen of this size (both parts).
      const ref = (backRef[size] ??= b);
      if (Math.abs(b.x - ref.x) > 1 || Math.abs(b.y - ref.y) > 1 || Math.abs(b.w - ref.w) > 1 || Math.abs(b.h - ref.h) > 1) fail(size, `${name}: Back at ${b.x},${b.y} ${b.w}x${b.h}, elsewhere ${ref.x},${ref.y} ${ref.w}x${ref.h}`);
      // Every screen has a way out: Back (or Leave) works, or the main menu button is there.
      const out = await page.locator('.tb-menu').count();
      if (b.disabled && !out) fail(size, `${name}: no way out`);
    }
    if (await page.evaluate(() => !!window.__careerWorld && !!document.querySelector('.cr'))) {
      // Rule 9: every player, club and competition name on a career screen is a link.
      checks++;
      const plain = await page.evaluate(() => {
        const w = window.__careerWorld;
        const names = new Set();
        for (const c of w.clubs) names.add(c.name);
        for (const c of w.competitions) names.add(c.name);
        const shown = document.body.innerText;
        for (const id in w.players) {
          const n = w.players[id].p.name;
          if (n.length >= 6 && shown.includes(n)) names.add(n);
        }
        // Where a plain name is right: a page's own title, tabs, form options, dialogs and pop-ups, the
        // path (its parts are buttons), screen-reader text, and hidden things.
        const allowed = (el) => el.closest('h1, [role="tab"], option, select, [role="dialog"], [role="alertdialog"], .overlay, .tb-crumb, [aria-hidden="true"], .sr-only, title, button[data-link], .cr-link-plain, .pac');
        const out = [];
        const walker = document.createTreeWalker(document.querySelector('.cr') ?? document.body, NodeFilter.SHOW_TEXT);
        for (let t = walker.nextNode(); t; t = walker.nextNode()) {
          const text = t.textContent;
          if (!text.trim() || allowed(t.parentElement) || t.parentElement.offsetParent === null) continue;
          for (const n of names) if (text.includes(n)) out.push(`"${n}" in ${t.parentElement.tagName.toLowerCase()}.${String(t.parentElement.className).split(' ')[0]}`);
        }
        return [...new Set(out)].slice(0, 5);
      });
      for (const p of plain) fail(size, `${name}: a name that is not a link: ${p}`);
    }
    // Nothing cut off with "…" (owner, 29 Nov 2026): a name or line that doesn't fit is a clipping failure.
    checks++;
    const cutOff = await page.evaluate(() =>
      [...document.querySelectorAll('body *')]
        .filter((e) => {
          if (e.closest('[aria-hidden="true"], .court-box, svg') || e.getClientRects().length === 0) return false;
          const s = getComputedStyle(e);
          return s.textOverflow === 'ellipsis' && s.overflowX !== 'visible' && !!e.textContent?.trim() && e.scrollWidth > e.clientWidth + 1;
        })
        .map((e) => `"${e.textContent.trim().slice(0, 40)}"`)
        .slice(0, 5),
    );
    for (const c of cutOff) fail(size, `${name}: text cut off with "…": ${c}`);
    if (stop) {
      // Rule 10: on a Continue-stop screen the top bar's Continue is the next step; none on the page.
      checks++;
      const second = await page.locator('.cr-main button:visible').filter({ hasText: /^\s*(Continue|On to|Sign \d+ more|Start the season)/ }).count();
      if (second) fail(size, `${name}: a second Continue on the page`);
      const label = ((await page.locator('.cr-continue-top').textContent()) ?? '').trim();
      if (/^Continue$/.test(label)) fail(size, `${name}: the top bar's Continue does not say what comes next ("${label}")`);
    }
    if (buttons) await sweepButtons(name);
  }

  const idle = async () => {
    await wait(page, 200);
    await page.locator('.cr-busy').waitFor({ state: 'detached', timeout: 900000 });
  };
  /** Answers every open decision (refuse) on Home, so Continue moves on. */
  const answerAll = async () => {
    for (let i = 0; i < 10 && (await page.locator('.ds-msgrow.decision').count()); i++) {
      await page.locator('.ds-msgrow.decision').first().locator('.ds-msg-ic').click();
      const d = page.locator('.ds-reader');
      if (await d.getByRole('button', { name: 'Refuse' }).count()) await d.getByRole('button', { name: 'Refuse' }).click();
      else {
        // A player who asked to talk (slice L1): the first answer, then back Home.
        await d.getByRole('button', { name: /Talk to him/ }).click();
        await page.locator('.ds-opt').first().click();
        await page.getByRole('button', { name: /^Done$/ }).click();
        await page.locator('.cr-nav', { hasText: 'Home' }).click();
      }
      await wait(page, 200);
    }
  };

  // Two parts a size, side by side: the career played through; the market screens (a prepared
  // world), Quick League and the friendly.
  if (part === 'career') {
  // ---- A career: the screens, browser back, Escape, reload ----
  await page.goto(`${base}/`);
  await screen('main menu', { menu: true });
  await page.getByRole('button', { name: /New career/ }).click();
  await page.locator('.cr-new-side .cr-start').waitFor({ timeout: 20000 });
  await screen('new career', { buttons: false }); // its buttons start careers: clicked below
  await page.getByRole('button', { name: /^Europe$/ }).click();
  await page.getByRole('button', { name: /^Lithuania$/ }).click();
  await page.locator('.cr-club').first().click();
  await page.locator('.cr-new-side .cr-start').click();
  await page.locator('.cr-side').waitFor();
  await screen('career: home', { buttons: false });
  const trail = [await hash(page)];
  const names = ['career: home'];
  // The trail is walked by clicking; its buttons are swept after the back/Escape checks below.
  const step = async (name, f) => {
    await f();
    await screen(name, { buttons: false });
    trail.push(await hash(page));
    names.push(name);
  };
  await step('career: squad', () => page.locator('.cr-nav', { hasText: 'Squad' }).click());
  await step('career: player (yours)', () => page.locator('.cr-table .cr-name').first().click());
  await step('career: competitions', () => page.locator('.cr-nav', { hasText: 'Competitions' }).click());
  await step('career: league table', () => page.locator('.cr-comp').first().click());
  await step('career: another club', () => page.locator('.cr-table tr:not(.me) .cr-name').first().click());
  await step("career: another club's player", () => page.locator('.cr-table .cr-name').first().click());
  await step('career: club (yours)', () => page.locator('.cr-nav', { hasText: 'Club' }).click());
  await step('career: tactics', () => page.locator('.cr-nav', { hasText: 'Tactics' }).click());
  await step('career: schedule', () => page.locator('.cr-nav', { hasText: 'Schedule' }).click());
  // A reload comes back to the same screen.
  const here = await hash(page);
  await page.reload();
  await page.locator('.tb').waitFor();
  await wait(page, 600);
  checks++;
  if ((await hash(page)) !== here) fail(size, `reload on ${here} went to ${await hash(page)}`);
  // Browser back, then Escape, walk the trail backwards.
  for (let i = trail.length - 2; i >= 0; i--) {
    if (i % 2 === 0) await page.goBack();
    else await page.keyboard.press('Escape');
    await wait(page, 400);
    checks++;
    const now = await hash(page);
    if (now !== trail[i]) fail(size, `${i % 2 === 0 ? 'browser back' : 'Escape'} from ${trail[i + 1]} went to ${now}, not ${trail[i]}`);
  }
  // Every button and name link on the trail's screens.
  for (let i = 0; i < trail.length; i++) await sweepButtons(names[i], trail[i]);
  // The path: its first part leads to its screen.
  await page.goto(`${base}/#/career/0/competition/big-league-europe`);
  await page.locator('.tb').waitFor();
  await wait(page, 800);
  await page.locator('.tb-crumb button').first().click();
  await wait(page);
  checks++;
  if (!(await hash(page)).includes('/competitions')) fail(size, `the path's first part led to ${await hash(page)}`);
  // Back from the first career screen of a fresh visit: the main menu.
  await page.goto(`${base}/`);
  await page.getByRole('button', { name: /Continue|Manage/ }).first().click().catch(() => {});
  await wait(page, 800);
  if ((await hash(page)).includes('/career/')) {
    await page.locator('.tb-back').click();
    await wait(page, 400);
    checks++;
    if ((await hash(page)) !== '#/') fail(size, `Back from the first career screen went to ${await hash(page)}, not the main menu`);
  }
  await page.goto(`${base}/#/career/0/home`);
  await page.locator('.cr-side').waitFor();

  // ---- The season: your game day, Leave from a match, the result, a box score, the review ----
  const toGameDay = async () => {
    for (let i = 0; i < 30 && !(await page.locator('.prep-screen').count()); i++) {
      await answerAll();
      if (await page.locator('.cr-moment').count()) await page.locator('.cr-moment .cr-start').click();
      else await page.locator('.cr-continue-top').click();
      await idle();
    }
  };
  await toGameDay();
  await screen('career: match preparation');
  checks++;
  if ((await backBox(page))?.label !== 'Leave') fail(size, 'match preparation has no Leave in the Back position');
  // Leave from preparation: back to the career, the game still to play.
  await page.locator('.tb-back').click();
  await wait(page, 400);
  checks++;
  if (!(await page.locator('.cr-side').count())) fail(size, `Leave from match preparation went to ${await hash(page)}`);
  // Watch, then leave the match: it asks, and the rest is simulated (the result counts).
  await page.locator('.cr-continue-top').click();
  await page.locator('.prep-screen').waitFor();
  await page.getByRole('button', { name: /^Watch/ }).click();
  await page.locator('.match').waitFor();
  await screen('career: match');
  await page.locator('.tb-back').click();
  await wait(page, 300);
  checks++;
  if (!(await page.locator('[role="alertdialog"]').count())) fail(size, 'Leave during a career match did not ask first');
  else {
    await page.getByRole('button', { name: /Leave the match/ }).click();
    await idle();
    checks++;
    const counted = await page.evaluate(() => /(Won|Lost) \d+–\d+/.test(document.body.innerText));
    if (!(await page.locator('.cr-side').count()) || !counted) fail(size, 'leaving a career match did not go back with the game simulated and counted');
  }
  await screen('career: home (in season)');
  // Simulate: the result screen, then Leave goes back to the career.
  await toGameDay();
  await page.getByRole('button', { name: /^Simulate$/ }).click();
  await page.locator('.res').waitFor({ timeout: 60000 });
  await idle();
  await screen('career: result');
  await page.locator('.tb-back').click();
  await wait(page, 400);
  checks++;
  if (!(await page.locator('.cr-side').count())) fail(size, `Leave from the result went to ${await hash(page)}`);
  await page.locator('.cr-nav', { hasText: 'Schedule' }).click();
  await page.locator('.cr-table .cr-name').filter({ hasText: /\d+–\d+/ }).first().click();
  await screen('career: box score');
  // Slice L1: the team meeting from the squad screen, and a chat from a player's Happiness tab.
  await page.locator('.cr-nav', { hasText: 'Squad' }).click();
  await page.locator('.cr-meeting').click();
  await page.locator('.ds-people').waitFor();
  await screen('career: team meeting');
  await page.locator('.cr-nav', { hasText: 'Squad' }).click();
  await page.locator('.cr-table .cr-name').first().click();
  await page.getByRole('tab', { name: 'Happiness', exact: true }).click();
  await page.getByRole('button', { name: /Talk to him|He wants to talk/ }).click();
  await page.locator('.ds-opt').first().waitFor();
  await screen('career: chat');
  // Simulate ahead (slice W2b): a menu, and each choice asks first.
  await page.locator('.cr-sim-end').click();
  await wait(page, 300);
  checks++;
  if (!(await page.locator('.slot-picker-box').count())) fail(size, 'Simulate ahead did not open its choices');
  await page.locator('.slot-picker-box .mm-career-slot', { hasText: /end of the regular season/ }).click();
  await wait(page, 300);
  checks++;
  if (!(await page.locator('[role="alertdialog"]').count())) fail(size, 'Simulate to the end of the regular season did not ask first');
  await page.getByRole('alertdialog').getByRole('button', { name: /Simulate/ }).click();
  await idle();
  // What Continue stopped for (your postseason starts, or a decision): Leave goes back to the career.
  if (await page.locator('.cr-moment').count()) {
    await screen('career: moment (postseason)');
    await page.locator('.tb-back').click();
    await wait(page, 400);
    checks++;
    if (!(await page.locator('.cr-side').count())) fail(size, `Leave from a moment went to ${await hash(page)}`);
  }
  await page.locator('.cr-nav', { hasText: 'Competitions' }).click();
  await page.locator('.cr-comp.cup').first().click();
  await screen('career: cup');
  await page.locator('.cr-nav', { hasText: 'Competitions' }).click();
  await page.locator('.cr-comp').first().click();
  await screen('career: league (postseason)');
  await page.locator('.cr-nav', { hasText: 'Competitions' }).click();
  await page.locator('.cr-chip', { hasText: 'History' }).click();
  await screen('career: history');
  // A game as Key moments: Leave asks first, then the rest is simulated.
  await page.locator('.cr-nav', { hasText: 'Home' }).click();
  for (let i = 0; i < 30 && !(await page.locator('.prep-screen').count()) && !(await page.locator('.cr-review').count()); i++) {
    await answerAll();
    if (await page.locator('.cr-moment').count()) await page.locator('.cr-moment .cr-start').click();
    else await page.locator('.cr-continue-top').click();
    await idle();
  }
  if (await page.locator('.prep-screen').count()) {
    await page.getByRole('button', { name: /^Key moments/ }).click();
    await page.locator('.cr-km').waitFor();
    await screen('career: key moments');
    await page.locator('.tb-back').click();
    await wait(page, 300);
    checks++;
    if (!(await page.locator('[role="alertdialog"]').count())) fail(size, 'Leave during Key moments did not ask first');
    else {
      await page.getByRole('button', { name: /Leave the match/ }).click();
      await idle();
    }
  }
  // On to the end of the season: the review, then the next season.
  for (let i = 0; i < 200 && !(await page.locator('.cr-review .cr-tabs').count()); i++) {
    if (await page.locator('.cr-moment').count()) {
      if (await page.getByRole('button', { name: /Simulate to the end of the season/ }).count()) await page.getByRole('button', { name: /Simulate to the end of the season/ }).click();
      else await page.locator('.cr-moment .cr-start').click();
    } else if (await page.locator('.prep-screen').count()) {
      await page.getByRole('button', { name: /^Simulate$/ }).click();
      await page.locator('.res').waitFor({ timeout: 60000 });
      await idle();
      await page.locator('.res').getByRole('button', { name: /Continue/ }).first().click();
    } else {
      await answerAll();
      await page.locator('.cr-continue-top').click();
    }
    await idle();
  }
  await screen('career: season review', { buttons: false }); // its button starts the next season: clicked next
  await page.getByRole('button', { name: /Start the next season/ }).click();
  await idle();
  // Before the new season (WORLD_SPEC §7.0): the contract screen, then the free agents, both Continue
  // stops (their buttons are swept in the market journey below, from a prepared world).
  await page.locator('.mk').waitFor();
  await screen('career: contracts', { stop: true, buttons: false });
  checks++;
  if (!(await hash(page)).endsWith('/contracts')) fail(size, `the next season opened ${await hash(page)}, not the contract screen`);
  checks++;
  if (await page.locator('.cr-sim-end').count()) fail(size, 'Simulate ahead shown during the offseason');
  // Home and back: Continue goes to the step that is on (after any decision is answered).
  await page.locator('.cr-nav', { hasText: 'Home' }).click();
  await screen('career: home (offseason)', { buttons: false });
  await answerAll();
  await page.locator('.cr-continue-top').click();
  await wait(page, 400);
  checks++;
  if (!(await hash(page)).endsWith('/contracts')) fail(size, `Continue from Home in the offseason went to ${await hash(page)}`);
  // Continue on the contract screen: asked once about players without a decision.
  await page.locator('.cr-continue-top').click();
  await wait(page, 400);
  if (await page.locator('[role="alertdialog"]').count()) {
    checks++;
    const q = (await page.getByRole('alertdialog').textContent()) ?? '';
    if (!/\d+ players? without a decision will leave\. Continue\?/.test(q)) fail(size, `the undecided-players question reads "${q.slice(0, 80)}"`);
    await page.keyboard.press('Escape');
    await wait(page, 300);
    checks++;
    if ((await page.locator('[role="alertdialog"]').count()) || !(await hash(page)).endsWith('/contracts')) fail(size, 'Escape on the "will leave" pop-up did not just close it');
    await page.locator('.cr-continue-top').click();
    await page.getByRole('alertdialog').getByRole('button', { name: /^Continue$/ }).click();
  }
  await page.locator('.mk').waitFor();
  await wait(page, 400);
  await screen('career: free agents', { stop: true, buttons: false });
  checks++;
  if (!(await hash(page)).endsWith('/freeagents')) fail(size, `after the contracts: ${await hash(page)}, not the free agents`);
  const label = ((await page.locator('.cr-continue-top').textContent()) ?? '').trim();
  if (/Sign \d+ more/.test(label)) {
    await page.locator('.cr-continue-top').click();
    await wait(page, 300);
    checks++;
    if (!(await page.getByRole('alertdialog').count())) fail(size, '"Sign n more" did not offer Auto-fill');
    else await page.getByRole('alertdialog').getByRole('button', { name: /^Auto-fill$/ }).click();
    await wait(page, 600);
  }
  checks++;
  if (!/On to the season/.test((await page.locator('.cr-continue-top').textContent()) ?? '')) fail(size, `with 13 players Continue reads "${await page.locator('.cr-continue-top').textContent()}"`);
  await page.locator('.cr-continue-top').click();
  await idle();
  await wait(page, 400);
  await screen('career: the next season', { buttons: false });
  checks++;
  if (!(await hash(page)).endsWith('/home')) fail(size, `after free agency: ${await hash(page)}, not Home`);
  checks++;
  if (!(await page.locator('.cr-continue-top').count())) fail(size, 'no Continue in the new season');
  checks++;
  if (!(await page.locator('.cr-sim-end').count()) && !(await page.locator('.ds-msgrow.decision').count())) fail(size, 'no Simulate ahead in the new season');

  // The main menu button saves the career and says so.
  await page.locator('.tb-menu').click();
  await wait(page, 600);
  checks++;
  if (!(await page.evaluate(() => /career is saved/i.test(document.body.innerText)))) fail(size, 'leaving a career did not say it was saved');

  } else {
  // ---- Contracts and free agents, from a prepared offseason (four or more expiring contracts) ----
  await loadOffseason(page);
  await page.goto(`${base}/#/career/0/home`);
  await page.locator('.cr-side').waitFor({ timeout: 30000 });
  await screen('market: home (offseason)');
  await answerAll();
  await page.locator('.cr-continue-top').click();
  await page.locator('.mk').waitFor();
  await screen('market: contracts', { stop: true });
  for (const view of ['Stats', 'Attributes']) {
    await page.locator('.mk-controls').getByRole('tab', { name: view }).click();
    await screen(`market: contracts (${view.toLowerCase()} view)`, { stop: true });
  }
  await page.locator('.mk-controls').getByRole('tab', { name: 'Overview' }).click();
  await page.locator('.cr-continue-top').click();
  if (await page.getByRole('alertdialog').count()) await page.getByRole('alertdialog').getByRole('button', { name: /^Continue$/ }).click();
  await page.locator('.mk').waitFor();
  await wait(page, 400);
  await screen('market: free agents', { stop: true });
  for (const view of ['Stats', 'Attributes', 'Overview']) {
    await page.locator('.mk-controls').getByRole('tab', { name: view }).click();
    if (view !== 'Overview') await screen(`market: free agents (${view.toLowerCase()} view)`, { stop: true });
  }
  if (/Sign \d+ more/.test((await page.locator('.cr-continue-top').textContent()) ?? '')) {
    await page.locator('.cr-continue-top').click();
    await page.getByRole('alertdialog').getByRole('button', { name: /^Auto-fill$/ }).click();
    await wait(page, 600);
  }
  await page.locator('.cr-continue-top').click();
  await idle();
  await wait(page, 400);
  await answerAll();
  await page.locator('.cr-nav', { hasText: 'Squad' }).click();
  await screen('market: squad');
  await page.locator('.cr-table .cr-name').nth(2).click();
  await page.locator('.cr-player').waitFor();
  await screen('market: player page (contract panel)');
  // Since slice L1 the contract panel is the player page's Contract tab.
  await page.getByRole('tab', { name: 'Contract', exact: true }).click();
  await page.getByRole('button', { name: 'Release' }).click();
  await wait(page, 300);
  checks++;
  if (!(await page.getByRole('alertdialog').count())) fail(size, 'Release did not ask first');
  else {
    checks++;
    if (!/keeps counting|costs nothing/.test((await page.getByRole('alertdialog').textContent()) ?? '')) fail(size, 'the release confirm does not say what it costs');
    await page.getByRole('button', { name: 'Keep him' }).click();
  }
  await page.getByRole('button', { name: 'Offer new contract' }).click();
  await page.locator('.ds-talks-c').waitFor();
  await screen('market: contract talks at any time');

  // ---- Quick League: hub, game plan, match (Leave asks, pauses), result ----
  await page.goto(`${base}/`);
  await page.getByRole('button', { name: /Pro League/ }).click();
  await screen('quick league: choose club', { buttons: false }); // its buttons start a league
  await page.locator('button.primary').last().click();
  await screen('quick league: hub');
  await page.locator('button.primary.big').first().click();
  await screen('quick league: game plan', { buttons: false }); // a form: its buttons change the plan
  await page.getByRole('button', { name: /Tip-off/ }).click();
  await page.locator('.match').waitFor();
  await screen('quick league: match');
  const leave = await backBox(page);
  checks++;
  if (leave?.label !== 'Leave') fail(size, 'the match has no Leave in the Back position');
  // Browser back during the match asks first, with the match paused; Keep playing stays.
  await page.goBack();
  await wait(page, 400);
  checks++;
  const asked = await page.locator('[role="alertdialog"]').count();
  const paused = await page.evaluate(() => window.__liveMatch?.paused);
  if (!asked) fail(size, 'browser back during a match did not ask first');
  if (!paused) fail(size, 'the match was not paused while asking');
  if (asked) await page.getByRole('button', { name: /Keep playing/ }).click();
  await wait(page, 300);
  checks++;
  if (!(await hash(page)).includes('/match')) fail(size, `"Keep playing" left the match (${await hash(page)})`);
  await playToEnd(page);
  await page.getByRole('button', { name: /See the result/ }).click();
  await screen('quick league: result');
  await page.locator('.tb-back').click();
  await wait(page, 400);
  checks++;
  if (!(await hash(page)).endsWith('/hub')) fail(size, `Leave from the result went to ${await hash(page)}, not the hub`);
  // Saved games, with a save.
  await page.locator('.tb-menu').click();
  await page.getByRole('button', { name: /Saved games/ }).click();
  await screen('saved games', { buttons: false }); // its buttons load and delete saves

  // ---- Friendly: game plan, match (Leave asks; leaving goes back to the menu) ----
  await page.goto(`${base}/`);
  await page.getByRole('button', { name: /Friendly match/ }).click();
  await screen('friendly: game plan', { buttons: false });
  await page.getByRole('button', { name: /Tip-off/ }).click();
  await page.locator('.match').waitFor();
  await screen('friendly: match');
  await page.locator('.tb-back').click();
  await wait(page, 300);
  checks++;
  if (!(await page.locator('[role="alertdialog"]').count())) fail(size, 'Leave during a friendly did not ask first');
  else {
    await page.getByRole('button', { name: /Leave the match/ }).click();
    await wait(page, 400);
    if ((await hash(page)) !== '#/') fail(size, `leaving the friendly went to ${await hash(page)}`);
  }
  }
  await ctx.close();
}

try {
  // The sizes and their two parts side by side: each its own browser context (its own saved careers).
  await Promise.all(
    SIZES.flatMap(([w, h]) =>
      ['career', 'market'].map((part) =>
        run(w, h, part).catch(async (e) => {
          fail(`${w}x${h}`, `could not continue (${part}): ${e.message.split('\n').slice(0, 3).join(' ')}`);
          // What the screen showed when the walk stopped.
          await pages.get(`${w}x${h} ${part}`)?.screenshot({ path: `frames/navsweep-stuck-${w}x${h}-${part}.png` }).catch(() => {});
        }),
      ),
    ),
  );
} finally {
  await browser.close();
  await server.close();
}
console.log(`Navigation sweep: ${checks} checks (${clicks} clicks), ${fails.length} failing, ${Math.round((Date.now() - T0) / 1000)} s.`);
for (const f of fails) console.log(`  FAIL ${f}`);
process.exit(fails.length ? 1 : 0);
