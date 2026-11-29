// The season lab line for slice L1 (briefs/L1.md "Done when"): over a simulated season, the share of
// first-team players per morale step (most "okay" or "good", "very low" rare), chats per club, and
// promises AI clubs broke. Reported to the design chat, which tunes.
//   npx tsx scripts/life-lab.ts [seed] [--club <id>]

import { createWorld } from '../src/game/world/generate';
import { takeOver } from '../src/game/world/query';
import { advanceAnswering, playOf, simulateInputs, startSeason } from '../src/game/season/play';
import { MORALES, type Morale, type World } from '../src/game/world/types';
import { LifeContext, lifeOf, moraleView } from '../src/game/life/life';

const seed = Number(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 7);
const ci = process.argv.indexOf('--club');
let w = startSeason(createWorld(seed));
const club = ci >= 0 ? process.argv[ci + 1] : w.clubs.find((c) => c.licence === 'licence')!.id;
w = takeOver(w, club, 'Lab');

const shares = (x: World) => {
  const n: Record<Morale, number> = { 'very low': 0, low: 0, okay: 0, good: 0, superb: 0 };
  let total = 0;
  for (const c of x.clubs)
    for (const id of c.roster) {
      n[x.players[id].morale]++;
      total++;
    }
  return MORALES.map((m) => `${m} ${((100 * n[m]) / total).toFixed(1)}%`).join(' · ');
};
const promises = (x: World) => {
  let broken = 0;
  let made = 0;
  for (const c of x.clubs) {
    if (c.id === x.human?.club) continue;
    for (const id of c.roster) {
      const life = lifeOf(x.players[id]);
      made += life.promises.length + life.events.filter((e) => e.kind === 'promise').length;
      broken += (life.broken ?? []).length;
    }
  }
  return { made, broken };
};

const t0 = Date.now();
let weeks = 0;
const snapshots: string[] = [];
const r = await advanceAnswering(w, simulateInputs, {
  mode: 'toEnd',
  onDay: (x) => {
    const d = playOf(x).day;
    if (d > 0 && d % 7 === 0 && d / 7 !== weeks) {
      weeks = d / 7;
      if (weeks % 4 === 0) snapshots.push(`week ${weeks}: ${shares(x)}`);
    }
  },
});
const end = r.w;
const p = promises(end);
const chats = (end.play?.inbox ?? []).filter((i) => i.decision && (i.decision as { kind: string }).kind === 'chat').length;
console.log(`seed ${seed}, your club ${end.clubs.find((c) => c.id === club)!.name}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
for (const s of snapshots) console.log(s);
console.log(`end of season: ${shares(end)}`);
const per = Object.values(end.play?.chats ?? {});
const clubs = end.clubs.length;
console.log(`chats players started: ${per.reduce((a, b) => a + b, 0)} in ${clubs} clubs, ${(per.reduce((a, b) => a + b, 0) / clubs).toFixed(1)} a club (most ${Math.max(0, ...per)}); yours ${chats}`);
console.log(`AI clubs: promises made ${p.made}, broken ${p.broken}`);
// What weighs on the unhappy (low and very low): each reason's share of them, and its average.
const why = new Map<string, { n: number; sum: number }>();
let unhappy = 0;
const ctx = new LifeContext(end);
for (const c of end.clubs)
  for (const id of c.roster) {
    const wp = end.players[id];
    if (wp.morale !== 'low' && wp.morale !== 'very low') continue;
    unhappy++;
    for (const r of moraleView(end, wp, ctx).reasons) {
      const k = `${r.key}${r.value < 0 ? '−' : '+'}`;
      const x = why.get(k) ?? { n: 0, sum: 0 };
      x.n++;
      x.sum += r.value;
      why.set(k, x);
    }
  }
console.log(
  `the unhappy (${unhappy}): ` +
    [...why.entries()]
      .sort((a, b) => b[1].n - a[1].n)
      .map(([k, x]) => `${k} ${((100 * x.n) / unhappy).toFixed(0)}% (avg ${(x.sum / x.n).toFixed(1)})`)
      .join(' · '),
);
