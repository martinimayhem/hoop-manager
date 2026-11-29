// A career at the start of the offseason, made headless for screenshots and sweeps: a world played
// through one whole season (every game simulated), the rollover done, your club one with at least
// four expiring contracts. Written as JSON for scripts/market-shots.mjs to load into a career slot.
//   npx tsx scripts/make-offseason-world.ts [out.json] [seed]
import { writeFileSync } from 'node:fs';
import { createWorld } from '../src/game/world/generate';
import { takeOver } from '../src/game/world/query';
import { simulateInputs, startSeason, advanceAnswering } from '../src/game/season/play';
import { startNextSeason } from '../src/game/season/rollover';
import { expiring } from '../src/game/season/contracts';

const out = process.argv[2] ?? 'frames/offseason-world.json';
const seed = Number(process.argv[3] ?? 7);
const base = createWorld(seed);
// A national first-tier club in Europe (budget system, not in the Big League), as the owner plays.
const candidates = base.competitions
  .filter((c) => c.kind === 'nationalLeague' && c.region === 'europe' && c.tier === 1)
  .flatMap((c) => c.clubs)
  .filter((id) => !base.clubs.find((c) => c.id === id)!.licence)
  .sort();
// The season is played without a manager (as an AI club, so no request is answered for you); then the
// club with the most contracts running out is taken over for the rollover: its expiring players come to
// your contract screen and its players' requests for a new contract to your inbox.
const r = await advanceAnswering(startSeason(base), simulateInputs, { mode: 'toEnd' });
const lastYear = (id: string) => r.w.clubs.find((c) => c.id === id)!.roster.filter((p) => r.w.players[p].contract!.years === 1).length;
// Four or more running out, and (if any such club has one) a request for a new contract to answer.
const order = [...candidates].sort((a, b) => lastYear(b) - lastYear(a)).filter((id) => lastYear(id) >= 4);
let pick = order[0];
let w = startNextSeason(takeOver(r.w, pick, 'Sweep'));
for (const id of order.slice(0, 12)) {
  const t = startNextSeason(takeOver(r.w, id, 'Sweep'));
  if (t.play!.inbox.some((i) => i.decision)) {
    pick = id;
    w = t;
    break;
  }
}
const asks = w.play!.inbox.filter((i) => i.decision).length;
console.log(`${w.clubs.find((c) => c.id === pick)!.name}: ${expiring(w, pick).length} contracts run out, ${asks} ask for a new one; season ${w.season}`);
writeFileSync(out, JSON.stringify(w));
console.log(`written ${out}`);
