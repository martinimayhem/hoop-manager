// Slice L1 part 1 (WORLD_SPEC §2.1): personality in words, squad roles, morale's reasons and its
// weekly move, the relationship, promises kept / at risk / broken and remembered at the next contract.

import { describe, expect, it } from 'vitest';
import { createWorld } from '../src/game/world/generate';
import { clubById, takeOver } from '../src/game/world/query';
import type { World, WorldPlayer } from '../src/game/world/types';
import { startSeason } from '../src/game/season/play';
import { interest, Market, ovr } from '../src/game/season/contracts';
import { bandOf, bondOf, checkPromise, lifeOf, moraleView, personalityWords, promise, rankRoles, roleOf, stepOf, weeklyLife, withLife } from '../src/game/life/life';
import { signedLife } from '../src/game/life/sign';
import { LIFE } from '../src/game/life/tuning';

const made = (() => {
  const w = createWorld(5);
  const club = w.competitions.find((c) => c.kind === 'nationalLeague' && c.region === 'europe' && c.tier === 1)!.clubs[0];
  return { w: startSeason(takeOver(w, club)), club };
})();
const CLUB = made.club;

/** The season on a given day (morale works on the regular season's weeks). */
const on = (w: World, day: number): World => ({ ...w, play: { ...w.play!, phase: 'regular', day, done: true } });
const roster = (w: World) => clubById(w, CLUB)!.roster;
/** His club's players by overall, best first. */
const ranked = (w: World) => [...roster(w)].sort((a, b) => ovr(w.players[b]) - ovr(w.players[a]) || (a < b ? -1 : 1));
const set = (w: World, id: string, f: (wp: WorldPlayer) => WorldPlayer): World => ({ ...w, players: { ...w.players, [id]: f(w.players[id]) } });
/** His last five games: these minutes (and starts). */
const played = (w: World, id: string, mins: number[], started = 0): World => ({
  ...w,
  play: { ...w.play!, recent: { ...(w.play!.recent ?? {}), [id]: mins.map((m, i) => [m, 10, 3, 2, i < started ? 1 : 0]) } },
});
/** The club wins `won` of its last five games. */
function results(w: World, won: number): World {
  const games = [...w.play!.games];
  const mine = games.filter((g) => !g.stage && (g.home === CLUB || g.away === CLUB)).slice(0, 5);
  mine.forEach((g, i) => {
    const win = i < won;
    games[g.id] = { ...g, score: (g.home === CLUB) === win ? [100, 90] : [90, 100] };
  });
  return { ...w, play: { ...w.play!, games } };
}
/** A plain player: no loyalty, temperament or professionalism words, paid what he asks. */
const plain = (w: World, id: string): World => set(w, id, (wp) => ({ ...wp, personality: { professionalism: 10, ambition: 10, loyalty: 10, temperament: 10 }, contract: { ...wp.contract!, wage: 1e9 } }));
const reason = (w: World, id: string, key: string) => moraleView(w, w.players[id]).reasons.filter((r) => r.key === key).reduce((s, r) => s + r.value, 0);

describe('personality in words (WORLD_SPEC §2.1, as in FM)', () => {
  it('WHEN traits are strong THEN up to two words, the strongest first', () => {
    expect(personalityWords({ professionalism: 10, ambition: 17, loyalty: 10, temperament: 16 })).toBe('Ambitious, short-tempered');
    expect(personalityWords({ professionalism: 19, ambition: 10, loyalty: 10, temperament: 10 })).toBe('Model professional');
    expect(personalityWords({ professionalism: 10, ambition: 10, loyalty: 10, temperament: 10 })).toBe('Balanced');
    expect(personalityWords({ professionalism: 16, ambition: 3, loyalty: 18, temperament: 2 })).toBe('Loyal, calm');
  });
});

describe('squad roles (WORLD_SPEC §2.1)', () => {
  it('WHEN no role is agreed THEN five start (the best at each position; owner, 29 Nov 2026), then by overall the sixth man, three in the rotation, the bench', () => {
    const w = made.w;
    const roles = rankRoles(w, clubById(w, CLUB)!);
    const rest = ranked(w).filter((id) => roles.get(id) !== 'starter' && roles.get(id) !== 'star').map((id) => roles.get(id));
    expect(ranked(w).filter((id) => roles.get(id) === 'starter' || roles.get(id) === 'star').length).toBe(5);
    expect(rest[0] === 'sixth' || rest[0] === 'prospect').toBe(true);
    expect(rest.slice(1, 4).every((r) => r === 'rotation' || r === 'prospect')).toBe(true);
    expect(rest.slice(4).every((r) => r === 'bench' || r === 'prospect')).toBe(true);
  });
  it('WHEN a role is agreed in his contract THEN that is his role', () => {
    const id = ranked(made.w)[12];
    const w = withLife(made.w, id, (l) => ({ ...l, role: 'starter' }));
    expect(roleOf(w, w.players[id])).toBe('starter');
  });
});

describe("morale's reasons move it the right way, by about the right amount (WORLD_SPEC §2.1)", () => {
  const starter = ranked(made.w).find((id) => roleOf(made.w, made.w.players[id]) === 'starter')!;
  const benchman = ranked(made.w).filter((id) => roleOf(made.w, made.w.players[id]) === 'bench').slice(-1)[0];
  // His band (a European club: 40-minute games, so 22–28 for a starter).
  const lo = bandOf(made.w, made.w.players[starter], 'starter')[0];
  const base = plain(plain(on(made.w, 70), starter), benchman);

  it('WHEN a starter plays well under his band THEN up to −20; in his band +4; a bench player playing big minutes THEN positive', () => {
    expect(reason(played(base, starter, [2, 2, 2, 2, 2]), starter, 'minutes')).toBeCloseTo(-LIFE.minutesMax);
    expect(reason(played(base, starter, [lo - 4, lo - 4, lo - 4, lo - 4, lo - 4]), starter, 'minutes')).toBeCloseTo(-4 * LIFE.perMinuteShort);
    expect(reason(played(base, starter, [lo + 2, lo + 2, lo + 2, lo + 2, lo + 2]), starter, 'minutes')).toBe(LIFE.inBand);
    expect(reason(played(base, benchman, [20, 20, 20, 20, 20]), benchman, 'minutes')).toBeGreaterThan(LIFE.inBand);
    expect(reason(played(base, benchman, [4, 4, 4, 4, 4]), benchman, 'minutes')).toBe(LIFE.inBand);
  });
  it('WHEN his club wins more than it expects THEN up to +10, fewer THEN down to −10; ambitious players count it double', () => {
    const won = results(base, 5);
    const lost = results(base, 0);
    expect(reason(won, starter, 'results')).toBeGreaterThan(0);
    expect(reason(won, starter, 'results')).toBeLessThanOrEqual(LIFE.resultsMax);
    expect(reason(lost, starter, 'results')).toBeLessThan(0);
    expect(reason(lost, starter, 'results')).toBeGreaterThanOrEqual(-LIFE.resultsMax);
    const amb = set(lost, starter, (wp) => ({ ...wp, personality: { ...wp.personality, ambition: 17 } }));
    expect(reason(amb, starter, 'results')).toBeCloseTo(2 * reason(lost, starter, 'results'));
  });
  it('WHEN his demand is at least 1.3 × his wage THEN −10; WHEN you refused his request THEN −10', () => {
    const cheap = set(base, starter, (wp) => ({ ...wp, contract: { ...wp.contract!, wage: 1000, years: 2 } }));
    expect(reason(cheap, starter, 'underpaid')).toBe(LIFE.underpaid);
    expect(reason(base, starter, 'underpaid')).toBe(0);
    const refused = set(base, starter, (wp) => ({ ...wp, deal: { refused: true } }));
    expect(reason(refused, starter, 'refused')).toBe(LIFE.refused);
  });
  it('WHEN a promise is being kept THEN +5; WHEN one is broken THEN −25 until six months have passed', () => {
    const kept = withLife(base, starter, (l) => ({ ...l, promises: [{ kind: 'minutes', minutes: 20, made: 0, from: 0, until: 1e9, source: 'chat', state: 'kept', misses: 0 }] }));
    expect(reason(kept, starter, 'promise')).toBe(LIFE.promiseKept);
    const now = 2026 * 365 + 70;
    const broken = withLife(base, starter, (l) => ({ ...l, promises: [{ kind: 'minutes', minutes: 20, made: 0, from: 0, until: now + 10, source: 'chat', state: 'broken', misses: 3 }] }));
    expect(reason(broken, starter, 'promise')).toBe(LIFE.promiseBroken);
    // Six months on it no longer counts: the weekly check drops it.
    const p = lifeOf(broken.players[starter]).promises[0];
    expect(checkPromise(broken, broken.players[starter], p, now + 11).p).toBeNull();
  });
  it('WHEN chats and meetings add up to more than ±15 THEN they count ±15 together', () => {
    const w = withLife(base, starter, (l) => ({ ...l, effects: [10, 10].map((value) => ({ kind: 'chat' as const, value, until: 1e9, text: 'praise' })) }));
    expect(reason(w, starter, 'talks')).toBeCloseTo(LIFE.talksMax);
  });
  it('WHEN he has a hot temper (15+) THEN negatives count 1.5×; WHEN he is professional (15+) THEN 0.75×; WHEN loyal (15+) THEN +5', () => {
    const w = played(base, starter, [lo - 4, lo - 4, lo - 4, lo - 4, lo - 4]);
    const plainV = reason(w, starter, 'minutes');
    const hot = set(w, starter, (wp) => ({ ...wp, personality: { ...wp.personality, temperament: 16 } }));
    const pro = set(w, starter, (wp) => ({ ...wp, personality: { ...wp.personality, professionalism: 16 } }));
    const loyal = set(w, starter, (wp) => ({ ...wp, personality: { ...wp.personality, loyalty: 16 } }));
    expect(reason(hot, starter, 'minutes')).toBeCloseTo(plainV * 1.5);
    expect(reason(pro, starter, 'minutes')).toBeCloseTo(plainV * 0.75);
    expect(reason(loyal, starter, 'loyal')).toBe(LIFE.loyalBonus);
  });
  it('WHEN a week passes THEN his score moves 35% of the way to its target, and his morale step follows', () => {
    const w = played(base, starter, [8, 8, 8, 8, 8]);
    const before = lifeOf(w.players[starter]).score;
    const target = moraleView(w, w.players[starter]).target;
    const after = weeklyLife(w).players[starter];
    expect(after.life!.score).toBeCloseTo(before + (target - before) * LIFE.move, 0);
    expect(after.morale).toBe(stepOf(after.life!.score));
    expect(after.life!.trend.length).toBe(1);
  });
  it('WHEN AI clubs play THEN their players live by the same rules', () => {
    const other = made.w.clubs.find((c) => c.id !== CLUB && c.roster.length)!;
    const id = other.roster[0];
    const w = played(on(made.w, 70), id, [0, 0, 0, 0, 0]);
    const after = weeklyLife(w).players[id];
    expect(after.life).toBeDefined();
    expect(after.life!.score).not.toBe(lifeOf(w.players[id]).score);
  });
});

describe('promises: checked weekly over the last five games, kept / at risk / broken, remembered (WORLD_SPEC §2.1)', () => {
  const id = ranked(made.w)[6];
  const base = on(made.w, 70);
  const now = 2026 * 365 + 70;
  const promised = (w: World) => promise({ ...w, play: { ...w.play!, day: 30 } }, id, { kind: 'minutes', minutes: 25, source: 'chat' });

  it('WHEN he gets the minutes promised THEN kept; WHEN not THEN at risk, and broken at the third week running', () => {
    const p0 = lifeOf(promised(base).players[id]).promises[0];
    const ok = checkPromise(played(base, id, [27, 27, 27, 27, 27]), base.players[id], p0, now);
    expect(ok.p!.state).toBe('kept');
    let w = played(base, id, [10, 10, 10, 10, 10]);
    let p = p0;
    const states: string[] = [];
    for (let week = 0; week < LIFE.missesToBreak; week++) {
      const c = checkPromise(w, w.players[id], p, now + 7 * week);
      p = c.p!;
      states.push(p.state);
    }
    expect(states).toEqual(['risk', 'risk', 'broken']);
  });
  it('WHEN a promise breaks THEN the relationship drops, he remembers it at his next contract (interest −10), and a new deal settles it', () => {
    let w = played(promised(base), id, [5, 5, 5, 5, 5]);
    const rel0 = lifeOf(w.players[id]).rel;
    for (let week = 0; week < 6; week++) w = weeklyLife({ ...w, play: { ...w.play!, day: 70 + 7 * week } });
    const life = lifeOf(w.players[id]);
    expect(life.broken?.length).toBe(1);
    expect(life.rel).toBeLessThan(rel0 + LIFE.relPromiseBroken + 6);
    // The same player, the same day, without the memory of it: 10 more interest in staying.
    const forgot = withLife(w, id, (l) => ({ ...l, broken: [] }));
    expect(interest(new Market(w), w.players[id], CLUB).score).toBeCloseTo(interest(new Market(forgot), forgot.players[id], CLUB).score + LIFE.brokenInterest, 5);
    expect(signedLife(w.players[id], CLUB)!.broken).toBeUndefined();
  });
  it('WHEN he was promised a start against a club THEN it is kept if he starts that game, broken if not', () => {
    const g = made.w.play!.games.find((x) => !x.stage && (x.home === CLUB || x.away === CLUB))!;
    const p = { kind: 'start' as const, game: g.id, vs: g.home === CLUB ? g.away : g.home, made: 0, from: 0, until: 1e9, source: 'chat' as const, state: 'open' as const, misses: 0 };
    const side = (starters: string[]) => ({ starters, quarterPoints: [], extras: {} as never, lines: [] });
    const playedWith = (starters: string[]): World => ({ ...base, play: { ...base.play!, games: base.play!.games.map((x) => (x.id === g.id ? { ...x, score: [90, 80] as [number, number] } : x)), boxes: { [g.id]: [side(starters), side([])] } } });
    expect(checkPromise(playedWith([id]), base.players[id], p, now).event?.good).toBe(true);
    expect(checkPromise(playedWith([]), base.players[id], p, now).p!.state).toBe('broken');
  });
  it('WHEN the relationship moves THEN its five steps read distant … very close', () => {
    expect([5, 25, 50, 70, 95].map(bondOf)).toEqual(['distant', 'cool', 'respects', 'close', 'veryClose']);
  });
});
