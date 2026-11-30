// Players are people (slice L1 part 1, WORLD_SPEC §2.1): personality in words, squad roles with
// their expected minutes, morale as a 0–100 score that moves once a week towards a target made of
// reasons (each a line in plain words), the relationship with you, and promises checked every week
// over his last five games. AI clubs' players live by the same rules, without the screens.
//
// Everything here is decided by the world alone (no randomness), so a season plays the same in one
// go or a day at a time. The numbers are in tuning.ts.

import type { GamePlan, Position } from '../../engine/types';
import { ageAt, dayStamp, Market, ovr, prospect } from '../season/contracts';
import type { BoxSide, SeasonGame } from '../season/types';
import { money } from '../world/money';
import { clubById, leagueOf, starScale, strength, toStars } from '../world/query';
import { MORALES, type Morale, type Personality, type World, type WorldClub, type WorldPlayer } from '../world/types';
import { LIFE } from './tuning';
import { ROLE_NAME, type Life, type LifeEvent, type LifePromise, type Role } from './types';

// ---------------------------------------------------------------------------
// Personality in words (WORLD_SPEC §2.1: as in FM, up to two)

/** "Ambitious, short-tempered", "Model professional", "Balanced". */
export function personalityWords(p: Personality): string {
  const t = LIFE;
  const words: [number, string][] = [];
  const add = (v: number, high: string, low: string) => {
    if (v >= t.traitHigh) words.push([v - 10, high]);
    else if (v <= t.traitLow) words.push([10 - v, low]);
  };
  add(p.professionalism, p.professionalism >= t.modelProfessional ? 'Model professional' : 'Professional', 'Casual');
  add(p.ambition, 'Ambitious', 'Unambitious');
  add(p.loyalty, 'Loyal', 'Fickle');
  add(p.temperament, 'Short-tempered', 'Calm');
  if (!words.length) return 'Balanced';
  const two = words.sort((a, b) => b[0] - a[0]).slice(0, 2).map((x) => x[1]);
  return two.map((x, i) => (i === 0 ? x : x[0].toLowerCase() + x.slice(1))).join(', ');
}

export const isAmbitious = (wp: WorldPlayer) => wp.personality.ambition >= LIFE.traitHigh;
export const isHotHeaded = (wp: WorldPlayer) => wp.personality.temperament >= LIFE.hotTemper;
export const isProfessional = (wp: WorldPlayer) => wp.personality.professionalism >= LIFE.professional;

// ---------------------------------------------------------------------------
// Morale and relationship steps

const STEP_SCORE: Record<Morale, number> = { 'very low': 10, low: 30, okay: 50, good: 70, superb: 90 };

/** The step a score falls in: very low under 20, low under 40, okay under 60, good under 80, superb. */
export function stepOf(score: number): Morale {
  const i = LIFE.steps.filter((s) => score >= s).length;
  return MORALES[i];
}

export type Bond = 'distant' | 'cool' | 'respects' | 'close' | 'veryClose';
const BONDS: Bond[] = ['distant', 'cool', 'respects', 'close', 'veryClose'];
/** The relationship's five steps (owner, 29 Nov 2026), worst to best, with a line under each. */
export const BOND_NAME: Record<Bond, string> = { distant: 'Distant', cool: 'Cool', respects: 'Respects you', close: 'Close', veryClose: 'Very close' };
export const BOND_NOTE: Record<Bond, string> = {
  distant: 'Doesn’t trust you',
  cool: 'Keeps his distance',
  respects: 'Respects you as his coach',
  close: 'Trusts you as a coach',
  veryClose: 'Would run through a wall for you',
};
export const bondOf = (rel: number): Bond => BONDS[LIFE.relSteps.filter((s) => rel >= s).length];

/** His life, or where it starts from: his morale step, a fresh relationship. */
export function lifeOf(wp: WorldPlayer): Life {
  return wp.life ?? { score: STEP_SCORE[wp.morale], trend: [], rel: LIFE.relStart, promises: [], effects: [], events: [] };
}

// ---------------------------------------------------------------------------
// Squad roles (WORLD_SPEC §2.1)

const roleCache = new WeakMap<WorldClub, Map<string, Role>>();

/**
 * Every first-team player's role (agreed roles aside), as clubs play them (owner, 29 Nov 2026): the
 * starters are the best player at each position (as every club's plan picks its five), the best of
 * them is the star player if he is 4★+; then by overall the sixth man, the rotation and the bench.
 * Under 21 with high potential outside the top six: a prospect.
 */
export function rankRoles(w: World, club: WorldClub): Map<string, Role> {
  let m = roleCache.get(club);
  if (m) return m;
  m = new Map();
  const scale = starScale(w, club.id);
  const sorted = club.roster.map((id) => w.players[id]).sort((a, b) => ovr(b) - ovr(a) || (a.p.id < b.p.id ? -1 : 1));
  const left = [...sorted];
  const five: WorldPlayer[] = [];
  for (const pos of ['PG', 'SG', 'SF', 'PF', 'C'] as const) {
    const p = left.find((x) => x.p.position === pos) ?? left[0];
    if (!p) break;
    five.push(p);
    left.splice(left.indexOf(p), 1);
  }
  const best = [...five].sort((a, b) => ovr(b) - ovr(a) || (a.p.id < b.p.id ? -1 : 1))[0];
  for (const wp of five) m.set(wp.p.id, wp === best && toStars(ovr(wp), scale) >= LIFE.starStars ? 'star' : 'starter');
  left.forEach((wp, k) => {
    const i = LIFE.starters + k;
    let r: Role = i < LIFE.sixthMan ? 'sixth' : i < LIFE.rotationTo ? 'rotation' : 'bench';
    if (ageAt(w, wp) < LIFE.prospectUnder && wp.p.attrs.potential - ovr(wp) >= LIFE.prospectGap) r = 'prospect';
    m!.set(wp.p.id, r);
  });
  roleCache.set(club, m);
  return m;
}

/** His role: the one agreed in his contract, otherwise his rank in the squad. */
export function roleOf(w: World, wp: WorldPlayer): Role {
  if (wp.life?.role) return wp.life.role;
  const club = wp.club ? clubById(w, wp.club) : undefined;
  return (club && rankRoles(w, club).get(wp.p.id)) ?? 'bench';
}

/** The minutes a game his role expects: [from, to]. */
export function bandOf(w: World, wp: WorldPlayer, role: Role): [number, number] {
  // Scaled to the length of his club's games: 48 minutes in America, 40 (FIBA) in Europe.
  const club = wp.club ? clubById(w, wp.club) : undefined;
  const k = club?.region === 'europe' ? LIFE.fibaShare : 1;
  const full = Math.round(48 * k);
  if (role === 'prospect') return [ageAt(w, wp) >= LIFE.prospectMinutesFrom ? Math.round(LIFE.prospectMinutes * k) : 0, full];
  const [lo, hi] = LIFE.bands[role];
  return [Math.round(lo * k), hi >= 48 ? full : Math.round(hi * k)];
}

/** "as a starter", "in the rotation", "off the bench". */
export function roleAs(role: Role): string {
  return role === 'rotation' ? 'in the rotation' : role === 'bench' ? 'off the bench' : `as a ${ROLE_NAME[role].toLowerCase()}`;
}

/** How many of each role a squad holds (contract talks show it). */
export function roleCounts(w: World, club: WorldClub): Record<Role, number> {
  const out: Record<Role, number> = { star: 0, starter: 0, sixth: 0, rotation: 0, bench: 0, prospect: 0 };
  for (const id of club.roster) out[roleOf(w, w.players[id])]++;
  return out;
}

// ---------------------------------------------------------------------------
// His last games (WORLD_SPEC §2.1: minutes, form and promises over the last 5)

export type Recent = number[][];
export const R = { min: 0, pts: 1, reb: 2, ast: 3, started: 4 } as const;

export function recentOf(w: World, id: string): Recent {
  return w.play?.recent?.[id] ?? [];
}

/** Adds a played game to its two first teams' last games (a player who sat out: 0 minutes). Mutates `recent`, a copy owned by the caller. */
export function addRecent(recent: Record<string, Recent>, w: World, g: SeasonGame, sides: [BoxSide, BoxSide]) {
  [g.home, g.away].forEach((clubId, s) => {
    const club = clubById(w, clubId);
    if (!club) return;
    const lines = new Map(sides[s].lines.map(([id, ...n]) => [id, n]));
    const starters = new Set(sides[s].starters);
    for (const id of club.roster) {
      const n = lines.get(id);
      const entry = n ? [Math.round((n[0] / 60) * 10) / 10, n[1], n[8] + n[9], n[10], starters.has(id) ? 1 : 0] : [0, 0, 0, 0, 0];
      recent[id] = [...(recent[id] ?? []), entry].slice(-LIFE.lastGames);
    }
  });
}

export const avgOf = (r: Recent, k: number) => (r.length ? r.reduce((s, x) => s + x[k], 0) / r.length : 0);
export const startsOf = (r: Recent) => r.reduce((s, x) => s + x[R.started], 0);

// ---------------------------------------------------------------------------
// The club: its last results against what it expects

/** What a club expects (owner, 29 Nov 2026): its squad's strength rank in its league, from 75% wins (strongest) to 25%. */
export function clubExpect(w: World, clubId: string): number {
  const league = leagueOf(w, clubId);
  if (!league || league.clubs.length < 2) return 0.5;
  const s = (id: string) => strength(w, clubById(w, id)!);
  const mine = s(clubId);
  const above = league.clubs.filter((id) => id !== clubId && s(id) > mine).length;
  return LIFE.expectTop - ((LIFE.expectTop - LIFE.expectBottom) * above) / (league.clubs.length - 1);
}

/** Each club's played games, newest first (one pass over the season). */
function lastGamesByClub(w: World): Map<string, SeasonGame[]> {
  const out = new Map<string, SeasonGame[]>();
  for (const g of w.play?.games ?? []) {
    if (!g.score) continue;
    for (const c of [g.home, g.away]) {
      const list = out.get(c);
      if (list) list.push(g);
      else out.set(c, [g]);
    }
  }
  for (const list of out.values()) list.sort((a, b) => b.day - a.day || b.id - a.id);
  return out;
}

/** Wins in a club's last games (up to five). */
export function lastResults(w: World, clubId: string, games?: SeasonGame[]): { won: number; played: number } {
  const list = (games ?? (w.play?.games ?? []).filter((g) => g.score && (g.home === clubId || g.away === clubId)).sort((a, b) => b.day - a.day || b.id - a.id)).slice(0, LIFE.lastGames);
  const won = list.filter((g) => (g.home === clubId ? g.score![0] > g.score![1] : g.score![1] > g.score![0])).length;
  return { won, played: list.length };
}

// ---------------------------------------------------------------------------
// Morale's reasons (WORLD_SPEC §2.1), each a line in plain words

export interface Reason {
  key: 'minutes' | 'results' | 'underpaid' | 'refused' | 'promise' | 'talks' | 'loyal';
  value: number;
  text: string;
}

export interface MoraleView {
  reasons: Reason[];
  /** Where his score is heading. */
  target: number;
  /** How his personality colours it ("Short-tempered: setbacks hit him harder"). */
  notes: string[];
  role: Role;
  band: [number, number];
  /** Minutes a game over his last games (null before enough games). */
  minutes: number | null;
  games: number;
}

/** What a weekly update needs once for the whole world. */
export class LifeContext {
  private market?: Market;
  private byClub?: Map<string, SeasonGame[]>;
  readonly now: number;
  constructor(public w: World) {
    this.now = dayStamp(w);
  }
  get m(): Market {
    return (this.market ??= new Market(this.w));
  }
  games(clubId: string): SeasonGame[] {
    return (this.byClub ??= lastGamesByClub(this.w)).get(clubId) ?? [];
  }
}

/** A sentence's first letter in lower case (names keep their capitals). */
export const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export const promiseWhat = (p: LifePromise, w?: World): string => {
  switch (p.kind) {
    case 'role':
      return ROLE_NAME[p.role!];
    case 'minutes':
      return `About ${p.minutes} minutes a game`;
    case 'position':
      return `Plays ${POSITION_NAME[p.position!]}`;
    case 'start':
      return `Starts against ${(w && p.vs && clubById(w, p.vs)?.name) ?? 'the next opponent'}`;
  }
};
const POSITION_NAME: Record<Position, string> = { PG: 'point guard', SG: 'shooting guard', SF: 'small forward', PF: 'power forward', C: 'centre' };

export function moraleView(w: World, wp: WorldPlayer, ctx: LifeContext = new LifeContext(w)): MoraleView {
  const t = LIFE;
  const life = lifeOf(wp);
  const role = roleOf(w, wp);
  const band = bandOf(w, wp, role);
  const recent = recentOf(w, wp.p.id);
  const reasons: Reason[] = [];
  const notes: string[] = [];
  const own = wp.status === 'club' && !!wp.club;
  let minutes: number | null = null;

  // Minutes over his last games against his role's band (the biggest reason).
  if (own && recent.length >= t.minGames) {
    const m = avgOf(recent, R.min);
    minutes = m;
    const [lo, hi] = band;
    const shown = m.toFixed(1);
    if (m < lo) reasons.push({ key: 'minutes', value: -Math.min(t.minutesMax, (lo - m) * t.perMinuteShort), text: `Wants more minutes: ${shown} a game, ${roleAs(role)} he expects ${lo}+` });
    else if (m > hi && role !== 'star' && role !== 'prospect') reasons.push({ key: 'minutes', value: Math.min(t.minutesMax, t.inBand + (m - hi) * t.perMinuteOver), text: `Enjoying more minutes than he expected (${shown} a game)` });
    else reasons.push({ key: 'minutes', value: t.inBand, text: `Happy with his minutes ${roleAs(role)} (${shown} a game)` });
  }

  // Results: the last five against what the club expects (ambitious players count them double).
  if (own) {
    const r = lastResults(w, wp.club!, ctx.games(wp.club!));
    if (r.played >= t.minGames) {
      const amb = isAmbitious(wp) ? 2 : 1;
      const v = Math.max(-t.resultsMax * amb, Math.min(t.resultsMax * amb, (r.won / r.played - clubExpect(w, wp.club!)) * t.resultsScale * amb));
      if (Math.abs(v) >= 1) reasons.push({ key: 'results', value: v, text: v > 0 ? `Enjoys playing for a winning team (won ${r.won} of the last ${r.played})` : `Frustrated by the results (won ${r.won} of the last ${r.played})` });
    }
  }

  // Contract: underpaid; a refused request for a new deal.
  if (own && wp.contract && wp.contract.years > 0) {
    const d = prospect(ctx.m, wp, wp.club!).demand;
    if (d >= t.underpaidRatio * wp.contract.wage) reasons.push({ key: 'underpaid', value: t.underpaid, text: `Feels underpaid: earns ${money(wp.contract.wage)}, thinks he is worth ${money(d)}` });
  }
  if (own && wp.deal?.refused) reasons.push({ key: 'refused', value: t.refused, text: 'Upset that you refused him a new contract' });

  // Promises: each kept one while it lasts; a broken one for six months.
  for (const p of life.promises) {
    if (p.state === 'kept') reasons.push({ key: 'promise', value: t.promiseKept, text: `Pleased you are keeping your promise: ${lowerFirst(promiseWhat(p, w))}` });
    if (p.state === 'broken') reasons.push({ key: 'promise', value: t.promiseBroken, text: `Angry that you broke your promise: ${lowerFirst(promiseWhat(p, w))}` });
  }

  // Loyalty to his club.
  if (own && wp.personality.loyalty >= t.loyal) reasons.push({ key: 'loyal', value: t.loyalBonus, text: 'Loyal to the club' });

  // Personality scales the negatives.
  let f = 1;
  if (isHotHeaded(wp)) {
    f *= t.hotTemperFactor;
    notes.push('Short-tempered: setbacks hit him harder');
  }
  if (isProfessional(wp)) {
    f *= t.professionalFactor;
    notes.push('Professional: takes setbacks in his stride');
  }
  for (const r of reasons) if (r.value < 0) r.value *= f;

  // Talks and meetings: each about three weeks, up to ±15 together (shown one by one, capped as a sum).
  const live = life.effects.filter((e) => e.until > ctx.now);
  const raw = live.reduce((s, e) => s + e.value * (e.value < 0 ? f : 1), 0);
  const scale = raw === 0 ? 1 : Math.min(1, t.talksMax / Math.abs(raw));
  for (const e of live) reasons.push({ key: 'talks', value: e.value * (e.value < 0 ? f : 1) * scale, text: e.text });

  const target = Math.max(0, Math.min(100, t.base + reasons.reduce((s, r) => s + r.value, 0)));
  return { reasons, target, notes, role, band, minutes, games: recent.length };
}

// ---------------------------------------------------------------------------
// Promises: checked every week over the last five games

function promiseMet(w: World, wp: WorldPlayer, p: LifePromise, recent: Recent, plan?: GamePlan): { met: boolean; note: string } {
  const m = avgOf(recent, R.min);
  const starts = startsOf(recent);
  const n = recent.length;
  switch (p.kind) {
    case 'role': {
      const [lo] = bandOf(w, wp, p.role!);
      const needStarts = p.role === 'star' || p.role === 'starter' ? LIFE.roleStarts : 0;
      const met = m >= lo - LIFE.minutesSlack && starts >= Math.min(needStarts, n);
      return { met, note: `${m.toFixed(1)} minutes a game, started ${starts} of the last ${n}` };
    }
    case 'minutes':
      return { met: m >= p.minutes! - LIFE.minutesSlack, note: `${m.toFixed(1)} minutes a game` };
    case 'position': {
      // Starting him at another position breaks it; on the bench he still plays his position.
      const slot = plan?.starters.indexOf(wp.p.id) ?? -1;
      const at = slot >= 0 ? (['PG', 'SG', 'SF', 'PF', 'C'] as const)[slot] : null;
      return { met: !at || at === p.position, note: at ? `starts at ${at}` : 'comes off the bench' };
    }
    case 'start':
      return { met: true, note: '' };
  }
}

type Checked = { p: LifePromise | null; event?: LifeEvent; rel: number; broke: boolean };

/** One week's check of one promise: kept, at risk, broken (for good), or over (kept to its end). */
export function checkPromise(w: World, wp: WorldPlayer, p: LifePromise, now: number, plan?: GamePlan): Checked {
  const t = LIFE;
  const what = promiseWhat(p, w);
  // A broken promise counts for six months, then only his memory of it is left.
  if (p.state === 'broken') return { p: now < p.until ? p : null, rel: 0, broke: false };
  if (p.kind === 'start') {
    const g = p.game !== undefined ? w.play?.games[p.game] : undefined;
    if (!g || g.off) return { p: null, rel: 0, broke: false };
    if (!g.score) return { p, rel: 0, broke: false };
    const started = !!w.play?.boxes[g.id]?.some((side) => side.starters.includes(wp.p.id));
    if (started) return { p: null, rel: t.relPromiseKept, broke: false, event: { at: now, text: `You kept your promise: ${lowerFirst(what)}`, good: true, kind: 'promise' } };
    return { p: { ...p, state: 'broken', until: now + t.brokenDays, note: 'he did not start' }, rel: t.relPromiseBroken, broke: true, event: { at: now, text: `You broke your promise: ${lowerFirst(what)}`, good: false, kind: 'promise' } };
  }
  if (now >= p.until) return { p: null, rel: t.relPromiseKept, broke: false, event: { at: now, text: `You kept your promise: ${lowerFirst(what)}`, good: true, kind: 'promise' } };
  if (now < p.from) return { p, rel: 0, broke: false };
  const recent = recentOf(w, wp.p.id);
  if (!recent.length) return { p, rel: 0, broke: false };
  const r = promiseMet(w, wp, p, recent, plan);
  if (r.met) return { p: { ...p, state: 'kept', misses: 0, note: r.note }, rel: 0, broke: false };
  const misses = p.misses + 1;
  if (misses >= t.missesToBreak)
    return { p: { ...p, state: 'broken', misses, until: now + t.brokenDays, note: r.note }, rel: t.relPromiseBroken, broke: true, event: { at: now, text: `You broke your promise: ${lowerFirst(what)}`, good: false, kind: 'promise' } };
  return { p: { ...p, state: 'risk', misses, note: r.note }, rel: 0, broke: false };
}

// ---------------------------------------------------------------------------
// The week (every Saturday): promises checked, morale moves towards its target, relationship

/** Players whose promise broke this week (the chats he starts, slice L1 part 3). */
export interface WeekNews {
  broken: { player: string; promise: LifePromise }[];
}

export function weeklyLife(w: World, plan?: GamePlan, news?: WeekNews): World {
  const t = LIFE;
  const ctx = new LifeContext(w);
  const now = ctx.now;
  const human = w.human?.club;
  const players = { ...w.players };
  for (const club of w.clubs) {
    const mine = club.id === human;
    for (const id of club.roster) {
      const wp = players[id];
      const before = lifeOf(wp);
      let rel = before.rel;
      const events = [...before.events];
      const broken = [...(before.broken ?? [])];
      const promises: LifePromise[] = [];
      for (const p of before.promises) {
        const c = checkPromise(w, wp, p, now, mine ? plan : undefined);
        if (c.p) promises.push(c.p);
        if (c.event) events.push(c.event);
        rel += c.rel;
        if (c.broke) {
          broken.push(now);
          news?.broken.push({ player: id, promise: c.p! });
        }
      }
      const effects = before.effects.filter((e) => e.until > now);
      const life: Life = { ...before, promises, effects, events: events.slice(-6), broken };
      if (!broken.length) delete life.broken;
      const view = moraleView(w, { ...wp, life }, ctx);
      const score = Math.max(0, Math.min(100, before.score + (view.target - before.score) * t.move));
      // Relationship with you: minutes against his role (your players only).
      if (mine && view.minutes !== null) rel += view.minutes >= view.band[0] ? t.relMinutesUp : t.relMinutesDown;
      life.rel = Math.max(0, Math.min(100, rel));
      life.score = Math.round(score * 10) / 10;
      life.trend = [...before.trend, life.score].slice(-t.trendWeeks);
      life.shortWeeks = view.minutes !== null && view.minutes < view.band[0] ? (before.shortWeeks ?? 0) + 1 : 0;
      life.lowWeeks = stepOf(score) === 'very low' ? (before.lowWeeks ?? 0) + 1 : 0;
      players[id] = { ...wp, morale: stepOf(score), life };
    }
  }
  return { ...w, players };
}

/** Whether today is a week's morale day: every seventh day of the season (a Saturday). */
export const isLifeDay = (day: number) => day > 0 && day % 7 === 0;

/** The next weekly check after a day (the Happiness tab: "checked again on 1 Dec"). */
export const nextLifeDay = (day: number) => (Math.floor(Math.max(0, day) / 7) + 1) * 7;

// ---------------------------------------------------------------------------
// Changes from outside (chats, meetings, contract talks)

/** A player's life changed (a chat, a meeting, a promise): returns the new world. */
export function withLife(w: World, id: string, f: (life: Life, wp: WorldPlayer) => Life): World {
  const wp = w.players[id];
  const life = f(lifeOf(wp), wp);
  return { ...w, players: { ...w.players, [id]: { ...wp, life, morale: stepOf(life.score) } } };
}

/** A new promise to a player. */
export function promise(w: World, id: string, p: Omit<LifePromise, 'made' | 'from' | 'until' | 'state' | 'misses'> & Partial<Pick<LifePromise, 'from' | 'until'>>): World {
  const now = dayStamp(w);
  const full: LifePromise = { made: now, from: now + LIFE.promiseGraceDays, until: now + LIFE.promiseGraceDays + LIFE.promiseDays, state: 'open', misses: 0, ...p };
  return withLife(w, id, (life) => ({ ...life, promises: [...life.promises.filter((x) => x.kind !== full.kind || x.state === 'broken'), full] }));
}
