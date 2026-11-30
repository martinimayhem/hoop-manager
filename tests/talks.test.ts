// Contract talks (WORLD_SPEC §7.4, slice L1 part 4) with the owner's answers of 30 Nov 2026: the role
// he wants and what a smaller one costs, the package valuation, counter-offers, patience and walking
// away, "suggest an offer", the promises a contract makes, the release clause, options, and the money.

import { describe, expect, it } from 'vitest';
import { createWorld } from '../src/game/world/generate';
import { clubById, takeOver } from '../src/game/world/query';
import type { Personality, World } from '../src/game/world/types';
import { startSeason, playOf } from '../src/game/season/play';
import { committed, countDown, dayStamp, talksClosed } from '../src/game/season/contracts';
import { BL_AMERICA } from '../src/game/season/post';
import { lifeOf } from '../src/game/life/life';
import {
  agreePromises,
  answerOption,
  firstPromises,
  firstTerms,
  negotiationOf,
  openTalks,
  patienceOf,
  propose,
  replyTo,
  seasonOptions,
  situation,
  stepsDown,
  suggest,
  TALKS,
  valueOf,
  wantedRole,
  yearlyAsk,
  type Terms,
} from '../src/game/season/talks';

const base = createWorld(5);
const euroClub = base.competitions.find((c) => c.kind === 'nationalLeague' && c.country === 'NL' && c.tier === 1)!.clubs[0];
const usClub = base.competitions.find((c) => c.id === BL_AMERICA)!.clubs[3];
const made = (club: string): World => {
  const w = startSeason(takeOver(base, club));
  return { ...w, play: { ...w.play!, phase: 'regular', day: 70, done: true } };
};
/** One of his club's players with 2+ seasons left, his personality set. */
const pick = (w: World, club: string, traits: Partial<Personality> = {}, k = 0) => {
  const id = clubById(w, club)!.roster.filter((x) => (w.players[x].contract?.years ?? 0) >= 2)[k];
  const wp = w.players[id];
  const p = { ...wp.personality, ambition: 10, professionalism: 10, temperament: 10, ...traits };
  return { w: { ...w, players: { ...w.players, [id]: { ...wp, personality: p, deal: undefined } } }, id };
};
const atStage2 = (w: World, id: string) => {
  const opened = openTalks(w, id);
  return agreePromises(opened, id, firstPromises(situation(opened, id)));
};

describe('stage 1: the role he wants and what a smaller one costs (WORLD_SPEC §7.4, owner 30 Nov 2026)', () => {
  it('WHEN he is ambitious THEN he wants one role higher than his place in the squad', () => {
    const plain = pick(made(euroClub), euroClub, { ambition: 10 }, 3);
    const amb = pick(made(euroClub), euroClub, { ambition: 17 }, 3);
    const place = wantedRole(plain.w, plain.w.players[plain.id], euroClub);
    const want = wantedRole(amb.w, amb.w.players[amb.id], euroClub);
    const order = ['star', 'starter', 'sixth', 'rotation', 'bench'];
    if (place !== 'star') expect(order.indexOf(want)).toBe(order.indexOf(place === 'prospect' ? 'bench' : place) - 1);
  });
  it('WHEN you agree one role smaller THEN his demand rises 15%; two smaller 35%; ambition 6 or less takes one step free', () => {
    const { w, id } = pick(made(euroClub), euroClub);
    const s = situation(w, id);
    const t = { release: s.clauseAsk };
    const at = (role: 'star' | 'starter' | 'sixth' | 'rotation' | 'bench') => yearlyAsk({ ...s, current: 0, wanted: 'starter' }, { ...firstPromises(s), role }, t);
    expect(at('sixth') / at('starter')).toBeCloseTo(1.15, 2);
    expect(at('rotation') / at('starter')).toBeCloseTo(1.35, 2);
    const low = { ...s.wp, personality: { ...s.wp.personality, ambition: 5 } };
    expect(stepsDown(low, 'starter', 'sixth')).toBe(0);
    expect(stepsDown(low, 'starter', 'rotation')).toBe(1);
  });
  it('WHEN an ambitious player is offered two roles below what he wants THEN he ends the talks', () => {
    const { w, id } = pick(made(euroClub), euroClub, { ambition: 17 });
    const opened = openTalks(w, id);
    const s = situation(opened, id);
    const order = ['star', 'starter', 'sixth', 'rotation', 'bench'] as const;
    const two = order[Math.min(4, order.indexOf(s.wanted as never) + 2)];
    const next = agreePromises(opened, id, { ...firstPromises(s), role: two });
    expect(negotiationOf(next, id)).toBeUndefined();
    expect(talksClosed(next, next.players[id], euroClub)).toBe('he walked out of talks');
  });
});

describe('stage 2: the package against his demand (WORLD_SPEC §7.4 step 3)', () => {
  const plain: Terms = { wage: 1_000_000, years: 3, bonus: 0, raise: 0, playoff: 0, release: 0, option: null };
  it('WHEN a package has a signing bonus, raises and a playoff bonus THEN they count (bonuses half)', () => {
    expect(valueOf(plain)).toBe(3_000_000);
    expect(valueOf({ ...plain, bonus: 300_000 })).toBe(3_300_000);
    expect(valueOf({ ...plain, raise: 0.05 })).toBeCloseTo(1_000_000 * (1 + 1.05 + 1.05 ** 2), -1);
    expect(valueOf({ ...plain, playoff: 100_000 })).toBe(3_000_000 + 0.5 * 100_000 * 3);
  });
  it('WHEN the last year is a team option THEN it counts half for him; a player option adds 5% of a year', () => {
    expect(valueOf({ ...plain, option: 'team' })).toBe(2_500_000);
    expect(valueOf({ ...plain, option: 'player' })).toBe(3_050_000);
  });
  it('WHEN he is offered his ask THEN he accepts; close THEN a counter-offer he accepts either way; far below THEN no', () => {
    const { w, id } = pick(made(euroClub), euroClub);
    const w2 = atStage2(w, id);
    const s = situation(w2, id);
    const agreed = negotiationOf(w2, id)!.agreed!;
    const t = firstTerms(w2, s, agreed);
    expect(replyTo(w2, s, agreed, t).kind).toBe('yes');
    const close = { ...t, wage: Math.round(t.wage * 0.9) };
    const r = replyTo(w2, s, agreed, close);
    if (close.wage >= s.current) {
      expect(r.kind).toBe('counter');
      expect(r.words).toMatch(/\$/);
      expect(replyTo(w2, s, agreed, { ...close, wage: r.counter!.wage }).kind).toBe('yes');
      expect(replyTo(w2, s, agreed, { ...close, bonus: r.counter!.bonus }).kind).toBe('yes');
    }
    expect(replyTo(w2, s, agreed, { ...t, wage: Math.max(s.current, Math.round(t.wage * 0.5)) }).kind).toBe('no');
  });
  it('WHEN you ask the assistant THEN his suggestion is accepted, and costs no more than his ask', () => {
    const { w, id } = pick(made(euroClub), euroClub, {}, 1);
    const w2 = atStage2(w, id);
    const s = situation(w2, id);
    const agreed = negotiationOf(w2, id)!.agreed!;
    const t = suggest(s, agreed, { ...firstTerms(w2, s, agreed), bonus: 500_000, raise: 0.08 });
    expect(replyTo(w2, s, agreed, t).kind).toBe('yes');
    expect(t.bonus).toBe(0);
    const r = propose(w2, id, t);
    expect(r.reply.kind).toBe('yes');
    expect(r.w.players[id].contract!.wage).toBe(t.wage);
  });
});

describe('patience and walking away (WORLD_SPEC §7.4 step 4)', () => {
  it('WHEN he is professional THEN 5 proposals; hot-tempered THEN 3; otherwise 4', () => {
    const { w, id } = pick(made(euroClub), euroClub);
    const wp = w.players[id];
    expect(patienceOf(wp)).toBe(4);
    expect(patienceOf({ ...wp, personality: { ...wp.personality, professionalism: 17 } })).toBe(5);
    expect(patienceOf({ ...wp, personality: { ...wp.personality, temperament: 17 } })).toBe(3);
  });
  it('WHEN a proposal is below his ask THEN it costs 1, a lowball 2; at zero he walks away for 30 days', () => {
    const { w, id } = pick(made(euroClub), euroClub);
    let cur = atStage2(w, id);
    const s = situation(cur, id);
    const agreed = negotiationOf(cur, id)!.agreed!;
    const t = firstTerms(cur, s, agreed);
    const close = { ...t, wage: Math.max(s.current, Math.round(t.wage * 0.92)) };
    const low = { ...t, wage: Math.max(s.current, Math.round(t.wage * 0.5)) };
    const max = negotiationOf(cur, id)!.patience;
    const c = propose(cur, id, close);
    if (c.reply.kind === 'counter') {
      expect(negotiationOf(c.w, id)!.patience).toBe(max - TALKS.costClose);
      cur = c.w;
    }
    const before = negotiationOf(cur, id)!.patience;
    const l = propose(cur, id, low);
    if (l.reply.kind === 'no' && before > TALKS.costLow) expect(negotiationOf(l.w, id)!.patience).toBe(before - TALKS.costLow);
    // Lowballs until he has had enough.
    cur = l.w;
    for (let i = 0; i < 5 && negotiationOf(cur, id); i++) cur = propose(cur, id, low).w;
    expect(negotiationOf(cur, id)).toBeUndefined();
    expect(talksClosed(cur, cur.players[id], euroClub)).toBe('he walked out of talks');
    const later: World = { ...cur, play: { ...cur.play!, day: 70 + TALKS.walkDays } };
    expect(talksClosed(later, later.players[id], euroClub)).toBeNull();
  });
});

describe('what a contract agrees (WORLD_SPEC §7.4 stage 1, §2.1)', () => {
  it('WHEN he signs THEN his role is agreed and judged, his position and a minutes promise too', () => {
    const { w, id } = pick(made(euroClub), euroClub, {}, 2);
    const opened = openTalks(w, id);
    const s = situation(opened, id);
    const w2 = agreePromises(opened, id, { ...firstPromises(s), minutes: 20 });
    const agreed = negotiationOf(w2, id)!.agreed!;
    const r = propose(w2, id, firstTerms(w2, s, agreed));
    expect(r.reply.kind).toBe('yes');
    const life = lifeOf(r.w.players[id]);
    expect(life.role).toBe(agreed.role);
    expect(life.promises.map((p) => p.kind).sort()).toEqual(['minutes', 'position', 'role']);
    expect(life.promises.every((p) => p.source === 'contract')).toBe(true);
  });
  it('WHEN a club outside the Big League signs him THEN he asks for a release clause of 3 × his demand; each half-demand lower raises his demand 5%', () => {
    const { w, id } = pick(made(euroClub), euroClub);
    const s = situation(w, id);
    expect(s.asksClause).toBe(true);
    const a = firstPromises(s);
    const full = yearlyAsk({ ...s, current: 0 }, a, { release: s.clauseAsk });
    expect(yearlyAsk({ ...s, current: 0 }, a, { release: s.clauseAsk - 0.5 * s.p.demand }) / full).toBeCloseTo(1.05, 2);
    expect(yearlyAsk({ ...s, current: 0 }, a, { release: s.clauseAsk - 1.0 * s.p.demand }) / full).toBeCloseTo(1.1, 2);
  });
  it('WHEN he signs with a signing bonus THEN it counts on this season’s money; a raise applies at the new season', () => {
    const { w, id } = pick(made(euroClub), euroClub, {}, 2);
    const w2 = atStage2(w, id);
    const s = situation(w2, id);
    const agreed = negotiationOf(w2, id)!.agreed!;
    const t = { ...firstTerms(w2, s, agreed), years: 3, bonus: 100_000, raise: 0.05 };
    const before = committed(w2, clubById(w2, euroClub)!, id);
    const r = propose(w2, id, t);
    expect(r.reply.kind).toBe('yes');
    expect(committed(r.w, clubById(r.w, euroClub)!)).toBe(before + t.wage + 100_000);
    const next = countDown(r.w);
    expect(next.players[id].contract!.wage).toBeGreaterThanOrEqual(Math.floor(t.wage * 1.05) - 10_000);
    expect(next.players[id].contract!.years).toBe(2);
  });
});

describe('options at the end of a season (cap system, owner 30 Nov 2026)', () => {
  it('WHEN your player has a team option on next season THEN you decide (keep or drop); a player option he uses if his demand is above his wage', () => {
    const w0 = made(usClub);
    const club = clubById(w0, usClub)!;
    const [a, b] = club.roster.filter((x) => (w0.players[x].contract?.years ?? 0) >= 1).slice(0, 2);
    const set = (w: World, id: string, c: object): World => ({ ...w, players: { ...w.players, [id]: { ...w.players[id], contract: { ...w.players[id].contract!, years: 2, ...c } } } });
    let w = set(set(w0, a, { option: 'team' }), b, { option: 'player', wage: 750_000 });
    w = seasonOptions(w);
    const item = playOf(w).inbox.findIndex((i) => i.decision?.kind === 'option');
    expect(item).toBeGreaterThanOrEqual(0);
    // He earns the minimum: his demand is above it, so he opts out.
    expect(w.players[b].contract!.years).toBe(1);
    const kept = answerOption(w, item, true);
    expect(kept.players[a].contract!.years).toBe(2);
    expect(kept.players[a].contract!.option).toBeUndefined();
    const dropped = answerOption(w, item, false);
    expect(dropped.players[a].contract!.years).toBe(1);
    expect(dayStamp(w)).toBeGreaterThan(0);
  });
});
