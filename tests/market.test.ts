// Player lists outside your club (GAME_FLOW §6.4, WORLD_SPEC §6): knowledge and range widths before
// scouts, exact stats, the filters, strengths and weaknesses, whom to compare with.

import { beforeAll, describe, expect, it } from 'vitest';
import { createWorld } from '../src/game/world/generate';
import { clubById, takeOver } from '../src/game/world/query';
import type { World } from '../src/game/world/types';
import { startSeason } from '../src/game/season/play';
import { autoOffseason, closeContracts, countDown, Market, openOffseason, prospect } from '../src/game/season/contracts';
import { comparePartner, DEFAULT_FILTER, filterRows, knowledge, rangeHalf, strengths, type MarketRow } from '../src/game/season/market';
import { ATTRIBUTE_GROUPS, DEFAULT_SCOUT_ACCURACY, scoutAttr } from '../src/game/scouting';
import { BL_EUROPE } from '../src/game/season/post';

let w: World;
let me: string;
beforeAll(() => {
  const base = createWorld(5);
  // A Dutch first-tier club (not in the Big League): its league, Europe, and America are all different.
  me = base.competitions.find((c) => c.kind === 'nationalLeague' && c.country === 'NL' && c.tier === 1)!.clubs.find((id) => !base.clubs.find((c) => c.id === id)!.licence)!;
  w = closeContracts(openOffseason(countDown(startSeason(takeOver(base, me)))));
});

describe('knowledge and range widths (WORLD_SPEC §6)', () => {
  it('WHEN a player plays in your league THEN knowledge is Good (±2); in your region Some (±4); elsewhere Little (±6)', () => {
    const league = w.competitions.find((c) => c.kind === 'nationalLeague' && c.clubs.includes(me))!;
    const sameLeague = w.players[clubById(w, league.clubs.find((c) => c !== me)!)!.roster[0]];
    const es = w.competitions.find((c) => c.kind === 'nationalLeague' && c.country === 'ES' && c.tier === 1)!;
    const region = w.players[clubById(w, es.clubs[0])!.roster[0]];
    const us = w.players[clubById(w, w.competitions.find((c) => c.id === 'us-division-3')!.clubs[0])!.roster[0]];
    expect(knowledge(w, sameLeague)).toBe('Good');
    expect(knowledge(w, region)).toBe('Some');
    expect(knowledge(w, us)).toBe('Little');
    expect([rangeHalf(w, sameLeague), rangeHalf(w, region), rangeHalf(w, us)]).toEqual([2, 4, 6]);
  });

  it('WHEN a range is drawn for any player THEN it is never wider than his knowledge allows (and always holds the true value)', () => {
    for (const wp of Object.values(w.players).filter((x) => x.status === 'club').slice(0, 600)) {
      const half = rangeHalf(w, wp);
      for (const g of ATTRIBUTE_GROUPS)
        for (const a of g.attrs) {
          const r = scoutAttr(wp.p, a.key, wp.reputation, DEFAULT_SCOUT_ACCURACY, 0, half);
          expect(r.hi - r.lo).toBeLessThanOrEqual(2 * half);
          expect(r.lo).toBeLessThanOrEqual(wp.p.attrs[a.key]);
          expect(r.hi).toBeGreaterThanOrEqual(wp.p.attrs[a.key]);
        }
    }
  });

  it('WHEN a player is well known THEN his range is narrower still', () => {
    const star = Object.values(w.players).sort((a, b) => b.reputation - a.reputation)[0];
    const r = scoutAttr(star.p, 'three', star.reputation, DEFAULT_SCOUT_ACCURACY, 0, 6);
    expect(r.hi - r.lo).toBeLessThan(12);
  });

  it('WHEN a free agent has no club THEN knowledge comes from where he last played, else his country', () => {
    const fa = w.players[w.freeAgents[0]];
    expect(['Good', 'Some', 'Little']).toContain(knowledge(w, fa));
    const dutch = { ...fa, career: [], club: undefined, nationality: 'NL' };
    expect(knowledge(w, dutch)).toBe('Some');
  });
});

describe('the filters (GAME_FLOW §6.4)', () => {
  let rows: MarketRow[];
  beforeAll(() => {
    const m = new Market(w);
    rows = w.freeAgents.map((id) => w.players[id]).map((wp) => ({ wp, p: prospect(m, wp, me) }));
  });

  it('WHEN the list opens THEN only affordable players who would consider you show, with a count of those who won’t', () => {
    expect(DEFAULT_FILTER).toEqual({ pos: 'All', age: 'any', affordable: true, showWont: false });
    const r = filterRows(w, rows, DEFAULT_FILTER);
    expect(r.rows.every((x) => x.p.interest.band !== 'wont' && x.p.affordable)).toBe(true);
    expect(r.wont).toBe(rows.filter((x) => x.p.interest.band === 'wont').length);
    const all = filterRows(w, rows, { ...DEFAULT_FILTER, affordable: false, showWont: true });
    expect(all.rows.length).toBe(rows.length);
  });

  it('WHEN you filter by position and age THEN only those players show', () => {
    const sg = filterRows(w, rows, { ...DEFAULT_FILTER, pos: 'SG', affordable: false, showWont: true }).rows;
    expect(sg.length).toBeGreaterThan(0);
    expect(sg.every((x) => x.wp.p.position === 'SG')).toBe(true);
    const age = (x: MarketRow) => w.season - x.wp.born;
    expect(filterRows(w, rows, { ...DEFAULT_FILTER, age: 'u25', affordable: false, showWont: true }).rows.every((x) => age(x) < 25)).toBe(true);
    expect(filterRows(w, rows, { ...DEFAULT_FILTER, age: '25-30', affordable: false, showWont: true }).rows.every((x) => age(x) >= 25 && age(x) <= 30)).toBe(true);
    expect(filterRows(w, rows, { ...DEFAULT_FILTER, age: 'o30', affordable: false, showWont: true }).rows.every((x) => age(x) > 30)).toBe(true);
  });
});

describe('the side panel', () => {
  it('WHEN a player is shown THEN his strengths are his best attributes and his weaknesses his worst', () => {
    const wp = w.players[w.freeAgents[0]];
    const s = strengths(wp.p.attrs);
    expect(s.good.length).toBeGreaterThan(0);
    expect(s.bad.length).toBeGreaterThan(0);
    expect(s.good.some((g) => s.bad.includes(g))).toBe(false);
  });

  it('WHEN you compare a free agent THEN he is set next to your best player at his position', () => {
    const fa = w.players[w.freeAgents.find((id) => w.players[id].p.position === 'C')!];
    const partner = comparePartner(w, fa)!;
    expect(partner.club).toBe(me);
    expect(partner.p.position).toBe('C');
  });

  it('WHEN the offseason runs on THEN the lists still work for every club (a smoke test)', () => {
    expect(autoOffseason(w).w.clubs.every((c) => c.roster.length === 13)).toBe(true);
    void BL_EUROPE;
  });
});
