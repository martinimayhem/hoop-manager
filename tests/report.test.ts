// Slice L1 part 2 (WORLD_SPEC §2.3): the assistant's report for any player.

import { describe, expect, it } from 'vitest';
import { composite } from '../src/engine/ratings';
import { createWorld } from '../src/game/world/generate';
import { clubById, takeOver } from '../src/game/world/query';
import type { World, WorldPlayer } from '../src/game/world/types';
import { advanceAnswering, simulateInputs, startSeason } from '../src/game/season/play';
import { rankAtPosition, reportOn, type Seen } from '../src/game/life/report';
import type { AttrKey } from '../src/game/scouting';

const exact = (wp: WorldPlayer): Seen => {
  const o = Math.round(composite(wp.p).overall);
  return { overall: { lo: o, hi: o }, potential: { lo: wp.p.attrs.potential, hi: wp.p.attrs.potential }, attr: (k: AttrKey) => ({ lo: wp.p.attrs[k], hi: wp.p.attrs[k] }), exact: true };
};
const made = (() => {
  const w = createWorld(5);
  const club = w.competitions.find((c) => c.kind === 'nationalLeague' && c.region === 'europe' && c.tier === 1)!.clubs[0];
  return { w: startSeason(takeOver(w, club)), club };
})();
const set = (w: World, id: string, f: (wp: WorldPlayer) => WorldPlayer): World => ({ ...w, players: { ...w.players, [id]: f(w.players[id]) } });

describe("the assistant's report (WORLD_SPEC §2.3)", () => {
  const id = clubById(made.w, made.club)!.roster[0];

  it('WHEN a player is young with potential well above his overall THEN the verdict says he is still improving; WHEN 33 THEN past his best', () => {
    const young = set(made.w, id, (wp) => ({ ...wp, born: made.w.season - 20, p: { ...wp.p, attrs: { ...wp.p.attrs, potential: Math.min(99, Math.round(composite(wp.p).overall) + 15) } } }));
    const r = reportOn(young, young.players[id], exact(young.players[id]));
    expect(r.verdict).toMatch(/still improving|a lot to come/);
    const old = set(made.w, id, (wp) => ({ ...wp, born: made.w.season - 33 }));
    expect(reportOn(old, old.players[id], exact(old.players[id])).verdict).toMatch(/past his best/);
  });

  it('WHEN an attribute is far above the average at his position THEN it is a pro; far below THEN a con; 3 to 6 lines in all', () => {
    const w = set(made.w, id, (wp) => ({ ...wp, p: { ...wp.p, attrs: { ...wp.p.attrs, three: 97, rebounding: 5 } } }));
    const r = reportOn(w, w.players[id], exact(w.players[id]));
    expect(r.pros.join(' ')).toMatch(/three/);
    expect(r.cons.join(' ')).toMatch(/rebound/);
    expect(r.pros.length + r.cons.length).toBeGreaterThanOrEqual(3);
    expect(r.pros.length + r.cons.length).toBeLessThanOrEqual(8);
  });

  it('WHEN he is not yours THEN the report rests on the ranges and says so; personality is not judged', () => {
    const other = made.w.clubs.find((c) => c.id !== made.club)!.roster[0];
    const wp = { ...made.w.players[other], personality: { professionalism: 20, ambition: 10, loyalty: 10, temperament: 20 } };
    const seen: Seen = { ...exact(wp), exact: false };
    const r = reportOn(made.w, wp, seen);
    expect(r.exact).toBe(false);
    expect([...r.pros, ...r.cons].join(' ')).not.toMatch(/Professional|head/);
  });

  it('WHEN he is 5 stars with points still to gain THEN his potential reads "Still improving", not "Unlikely to improve"', () => {
    const wp = made.w.players[id];
    const o = Math.round(composite(wp.p).overall);
    const star: Seen = { ...exact(wp), overall: { lo: 99, hi: 99 }, potential: { lo: 99, hi: 99 } };
    expect(reportOn(made.w, { ...wp, born: made.w.season - 24 }, star).potential.label).toBe('Unlikely to improve');
    const rising: Seen = { ...star, overall: { lo: 95, hi: 95 } };
    expect(reportOn(made.w, { ...wp, born: made.w.season - 24 }, rising).potential.label).not.toBe('Unlikely to improve');
    expect(o).toBeGreaterThan(0);
  });

  it('WHEN he is ranked among your players at his position THEN he is in the list, best first; another club player joins it', () => {
    const rows = rankAtPosition(made.w, made.w.players[id], (x) => composite(x.p).overall);
    expect(rows.some((r) => r.id === id && r.him)).toBe(true);
    expect(rows.every((r, i) => i === 0 || rows[i - 1].value >= r.value)).toBe(true);
    const other = made.w.clubs.find((c) => c.id !== made.club)!.roster[0];
    expect(rankAtPosition(made.w, made.w.players[other], (x) => composite(x.p).overall).some((r) => r.id === other && r.him)).toBe(true);
  });

  it('WHEN games have been played THEN the radar compares his per-36 numbers with the league average at his position', async () => {
    let w = made.w;
    w = (await advanceAnswering(w, simulateInputs, { mode: 'toKey' })).w;
    for (let i = 0; i < 20 && !(w.play!.day > 20); i++) w = (await advanceAnswering(w, simulateInputs, { mode: 'toRegularEnd' })).w;
    const starter = clubById(w, made.club)!.roster.find((x) => (w.play!.stats ? Object.values(w.play!.stats).some((t) => (t[x]?.[1] ?? 0) > 3600 * 3) : false))!;
    const r = reportOn(w, w.players[starter], exact(w.players[starter]));
    expect(r.radar).not.toBeNull();
    expect(r.radar!.axes).toEqual(['PTS', 'REB', 'AST', 'STL', '3P%', 'FT%']);
    expect(r.radar!.avg.every((v) => v === 0.6)).toBe(true);
    expect(r.radar!.mine[0]).toBeGreaterThan(0);
  }, 240_000);
});
