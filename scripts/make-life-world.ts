// A career in the middle of its season, made headless for L1's screenshots, sweeps and manager test:
// a European first-tier club's season played (your games simulated too) to a week's end, so morale,
// roles, last games and the weekly checks have something to show. Written as JSON for the shot scripts
// to load into career slot 0.
//   npx tsx scripts/make-life-world.ts [out.json] [seed] [weeks]

import { writeFileSync } from 'node:fs';
import { createWorld } from '../src/game/world/generate';
import { takeOver } from '../src/game/world/query';
import { advance, finishGameDay, humanGameToday, inputFor, outputFrom, playInput, playOf, simulateInputs, startSeason } from '../src/game/season/play';
import { answerRequest, openDecisions } from '../src/game/season/contracts';
import type { World } from '../src/game/world/types';
import { promise, rankRoles } from '../src/game/life/life';
import { answerChatsAuto } from '../src/game/life/chats';

const out = process.argv[2] ?? 'frames/life-world.json';
const seed = Number(process.argv[3] ?? 7);
const weeks = Number(process.argv[4] ?? 9);
const base = createWorld(seed);
const club =
  base.competitions
    .filter((c) => c.kind === 'nationalLeague' && c.region === 'europe' && c.tier === 1)
    .flatMap((c) => c.clubs)
    .filter((id) => base.clubs.find((c) => c.id === id)!.licence)
    .sort()[0] ?? base.clubs[0].id;
let w: World = takeOver(startSeason(base), club, 'Life');
const until = weeks * 7;
// For the screenshots before chats exist (part 3): at week 5 two promises are made with the game's own
// promise(): the sixth man is promised a starter's role, a bench player 25 minutes a game.
let promised = false;
// Continue, day by day; your games simulated; requests refused; news read.
while (playOf(w).phase !== 'review' && (playOf(w).day < until || !playOf(w).done)) {
  const r = await advance(w, simulateInputs, { mode: 'continue' });
  w = r.w;
  if (r.stop === 'decision') {
    // A player who asked to talk in the last two weeks: kept open (the inbox decision and the chat to show).
    if (playOf(w).day >= until - 14 && openDecisions(w).some((i) => i.decision?.kind === 'chat')) break;
    for (const item of openDecisions(w)) if (item.decision?.kind === 'newContract') w = answerRequest(w, playOf(w).inbox.indexOf(item), 'refuse');
    w = answerChatsAuto(w);
  }
  else if (r.stop === 'moment') w = { ...w, play: { ...playOf(w), moment: null } };
  else if (r.stop === 'gameDay') {
    const g = humanGameToday(w)!;
    w = await finishGameDay(w, outputFrom(g.id, playInput(inputFor(w, g))), simulateInputs, 'simulate');
  } else if (r.stop === 'end') break;
  if (!promised && playOf(w).day >= 35) {
    promised = true;
    const roles = rankRoles(w, w.clubs.find((c) => c.id === club)!);
    const pick = (r: string) => [...roles.entries()].find(([, x]) => x === r)?.[0];
    const sixth = pick('sixth');
    const bench = pick('bench');
    if (sixth) w = promise(w, sixth, { kind: 'role', role: 'starter', source: 'chat' });
    if (bench) w = promise(w, bench, { kind: 'minutes', minutes: 25, source: 'chat' });
  }
  if (playOf(w).day >= until && playOf(w).done) break;
}
const me = w.clubs.find((c) => c.id === club)!;
console.log(`${me.name}: day ${playOf(w).day}, season ${w.season}`);
writeFileSync(out, JSON.stringify(w));
console.log(`written ${out}`);
