// The assistant's player report (slice L1 part 2, WORLD_SPEC §2.3; FM's Overall Report), for any
// player: a one-line verdict, ability and potential stars with a label against his league, pros and
// cons in words (his attributes against the average at his position, his last five games, his
// personality and age), a per-36-minutes radar against the league average at his position, and his
// rank among your players at his position. Players outside your club are judged on the scouts' ranges
// (their middle), and the report says so. Numbers to tune are in tuning.ts (REPORT).

import type { Position } from '../../engine/types';
import type { AttrKey, Range } from '../scouting';
import { seasonLine, type SeasonLine } from '../season/play';
import { STAT_KEYS } from '../season/types';
import { clubById, starScale, toStars, type StarScale } from '../world/query';
import type { World, WorldPlayer } from '../world/types';
import { ageAt } from '../season/contracts';
import { avgOf, isHotHeaded, isProfessional, R, recentOf } from './life';
import { REPORT } from './tuning';

/** What the report needs to know about a player that depends on who looks (scout ranges for outsiders). */
export interface Seen {
  /** His overall and potential as your staff see them (a range for outsiders). */
  overall: Range;
  potential: Range;
  attr: (k: AttrKey) => Range;
  /** Exact (your own player) or a scout's estimate. */
  exact: boolean;
}

export interface Report {
  verdict: string;
  ability: { stars: number; label: string };
  potential: { stars: number; label: string };
  pros: string[];
  cons: string[];
  /** Per 36 minutes against the league average at his position (null: not enough minutes). */
  radar: { axes: string[]; his: number[]; avg: number[]; mine: number[]; league: number[]; note: string } | null;
  scale: StarScale;
  exact: boolean;
}

const mid = (r: Range) => (r.lo + r.hi) / 2;

// ---------------------------------------------------------------------------
// Labels

/** "Good Big League starter", "Could become a star", "Unlikely to improve". */
function abilityLabel(stars: number, label: string): string {
  const league = label.replace(/^the /, '');
  if (stars >= 4.5) return `One of the best in the ${league}`;
  if (stars >= 3.5) return `Good ${league} starter`;
  if (stars >= 3) return `Decent ${league} starter`;
  if (stars >= 2.5) return `${league} rotation player`;
  if (stars >= 1.5) return `${league} bench player`;
  return `Not good enough for the ${league}`;
}

function potentialLabel(ab: number, pot: number, age: number, ratingGap: number): string {
  const gap = pot - ab;
  // Stars stop at five: a star with points still to gain is still improving.
  if (gap < 0.5 && ratingGap >= REPORT.stillImproving && age < REPORT.pastBestFrom) return 'Still improving';
  if (gap < 0.5) return age >= REPORT.pastBestFrom ? 'Will start to decline' : 'Unlikely to improve';
  if (pot >= 4.5) return 'Could become a star';
  if (pot >= 3.5) return 'Could become a good starter';
  if (gap >= 1) return 'Will improve';
  return 'Room to improve a little';
}

/** One line from ability, age and potential: "Key starter, still improving", "Squad player in his prime", "Past his best". */
function verdictOf(ab: number, pot: number, age: number, ratingGap: number): string {
  const level = ab >= 4.5 ? 'Star player' : ab >= 3.5 ? 'Key starter' : ab >= 3 ? 'Solid starter' : ab >= 2 ? 'Squad player' : 'Fringe player';
  if (age >= REPORT.pastBestFrom) return `${level}, past his best`;
  if ((pot - ab >= 0.5 || ratingGap >= REPORT.stillImproving) && age < REPORT.primeFrom) return `${level}, still improving`;
  if (age <= REPORT.youngTo && pot - ab >= 1.5) return `${level} with a lot to come`;
  return `${level} in his prime`;
}

// ---------------------------------------------------------------------------
// Pros and cons from his attributes against the average at his position

const ATTR_WORDS: Record<AttrKey, { pro: (v: number) => string; con: string }> = {
  speed: { pro: (v) => (v >= 85 ? 'Blistering pace' : 'Quick'), con: 'Slow on his feet' },
  stamina: { pro: () => 'Plays big minutes without tiring', con: 'Tires quickly' },
  shooting: { pro: (v) => (v >= 85 ? 'Elite mid-range shooter' : 'Reliable from mid-range'), con: 'Struggles from mid-range' },
  three: { pro: (v) => (v >= 85 ? 'Elite shooter from three' : 'Dangerous from three'), con: 'Not a threat from three' },
  freeThrow: { pro: () => 'Sure at the free-throw line', con: 'Shaky free-throw shooter' },
  layup: { pro: () => 'Finishes well at the rim', con: 'Soft finisher at the rim' },
  dunk: { pro: () => 'Explosive finisher above the rim', con: 'Rarely finishes above the rim' },
  passing: { pro: (v) => (v >= 85 ? 'Elite passer' : 'Good passer'), con: 'A poor passer' },
  dribbling: { pro: () => 'Handles the ball well', con: 'Loose with the ball' },
  rebounding: { pro: () => 'Strong rebounder', con: 'Rarely wins a rebound' },
  tactics: { pro: () => 'Reads the game well', con: 'Poor reader of the game' },
};

const avgCache = new WeakMap<object, Map<string, Record<string, number>>>();

/** The average attributes of players at a position in a star scale's league (its clubs' first teams). */
function positionAverages(w: World, scale: StarScale, pos: Position): Record<string, number> {
  let byKey = avgCache.get(w.players);
  if (!byKey) avgCache.set(w.players, (byKey = new Map()));
  const key = `${scale.comp ?? 'world'}|${pos}`;
  const hit = byKey.get(key);
  if (hit) return hit;
  const clubs = scaleClubs(w, scale);
  const sum: Record<string, number> = {};
  let n = 0;
  for (const c of clubs)
    for (const id of c.roster) {
      const p = w.players[id].p;
      if (p.position !== pos) continue;
      n++;
      for (const [k, v] of Object.entries(p.attrs)) sum[k] = (sum[k] ?? 0) + (v as number);
    }
  const out: Record<string, number> = {};
  for (const k of Object.keys(sum)) out[k] = sum[k] / Math.max(1, n);
  byKey.set(key, out);
  return out;
}

/** The clubs a star scale compares with: the whole Big League, or one league. */
function scaleClubs(w: World, scale: StarScale) {
  const comps = scale.comp === 'big-league' || scale.label.includes('Big League') ? w.competitions.filter((c) => c.kind === 'bigLeague') : w.competitions.filter((c) => c.id === scale.comp);
  return comps.flatMap((c) => c.clubs).map((id) => clubById(w, id)!).filter(Boolean);
}

// ---------------------------------------------------------------------------
// Per 36 minutes

export const RADAR_AXES = ['PTS', 'REB', 'AST', 'STL', '3P%', 'FT%'];

function per36(s: SeasonLine): number[] {
  const m = s.seconds / 60;
  const k = m > 0 ? 36 / m : 0;
  return [s.pts * k, (s.oreb + s.dreb) * k, s.ast * k, s.stl * k, s.tpa ? s.tpm / s.tpa : 0, s.fta ? s.ftm / s.fta : 0];
}

const leagueCache = new WeakMap<object, Map<string, number[] | null>>();

/** The league's average per 36 at a position this season: over players with enough minutes. */
function leaguePer36(w: World, scale: StarScale, pos: Position): number[] | null {
  const stats = w.play?.stats;
  if (!stats) return null;
  let byKey = leagueCache.get(stats);
  if (!byKey) leagueCache.set(stats, (byKey = new Map()));
  const key = `${scale.comp ?? 'world'}|${pos}`;
  if (byKey.has(key)) return byKey.get(key)!;
  const sums = new Array(STAT_KEYS.length).fill(0);
  let any = false;
  for (const c of scaleClubs(w, scale))
    for (const id of c.roster) {
      if (w.players[id].p.position !== pos) continue;
      const s = seasonLine(w, id);
      if (!s || s.seconds / 60 < REPORT.radarMinutes) continue;
      any = true;
      STAT_KEYS.forEach((k, i) => (sums[i] += s[k]));
    }
  const out = any ? per36({ games: 1, ...Object.fromEntries(STAT_KEYS.map((k, i) => [k, sums[i]])) } as SeasonLine) : null;
  byKey.set(key, out);
  return out;
}

// ---------------------------------------------------------------------------

/** The assistant's report on a player, as your staff see him. */
export function reportOn(w: World, wp: WorldPlayer, seen: Seen): Report {
  const t = REPORT;
  const scale = starScale(w, wp.club ?? w.human?.club ?? w.clubs[0].id);
  const league = scale.label;
  const ab = toStars(mid(seen.overall), scale);
  const pot = Math.max(ab, toStars(mid(seen.potential), scale));
  const age = ageAt(w, wp);
  const pros: string[] = [];
  const cons: string[] = [];

  // Attributes against the average at his position in his league: the biggest differences.
  const avg = positionAverages(w, scale, wp.p.position);
  const diffs = (Object.keys(ATTR_WORDS) as AttrKey[]).map((k) => ({ k, v: mid(seen.attr(k)), d: mid(seen.attr(k)) - (avg[k] ?? 50) })).sort((a, b) => b.d - a.d);
  for (const x of diffs.filter((x) => x.d >= t.attrGap).slice(0, t.attrLines)) pros.push(ATTR_WORDS[x.k].pro(x.v));
  for (const x of [...diffs].reverse().filter((x) => x.d <= -t.attrGap).slice(0, t.attrLines)) cons.push(ATTR_WORDS[x.k].con);
  // At least three lines in all (WORLD_SPEC §2.3: 3–6): the next biggest differences fill in.
  const used = new Set([...pros, ...cons]);
  for (const x of [...diffs].sort((a, b) => Math.abs(b.d) - Math.abs(a.d))) {
    if (pros.length + cons.length >= t.minLines || Math.abs(x.d) < t.attrGapMin) break;
    const line = x.d > 0 ? ATTR_WORDS[x.k].pro(x.v) : ATTR_WORDS[x.k].con;
    if (used.has(line)) continue;
    used.add(line);
    (x.d > 0 ? pros : cons).push(line);
  }

  // Form: his last five games against his season.
  const recent = recentOf(w, wp.p.id);
  const season = seasonLine(w, wp.p.id);
  if (recent.length >= 3 && season && season.games >= recent.length + 2) {
    const last = avgOf(recent, R.pts);
    const all = season.pts / season.games;
    if (last >= all + Math.max(t.formPoints, all * t.formShare)) pros.push(`In strong form: ${last.toFixed(1)} points a game in his last ${recent.length}`);
    else if (last <= all - Math.max(t.formPoints, all * t.formShare)) cons.push(`Out of form: ${last.toFixed(1)} points a game in his last ${recent.length}`);
  }

  // Personality (known for your own players) and age.
  if (seen.exact) {
    if (isProfessional(wp)) pros.push('Professional: trains hard');
    if (isHotHeaded(wp)) cons.push('Can lose his head when things go against him');
  }
  if (age <= t.youngTo && pot - ab >= 1) pros.push('Young, with room to grow');
  if (age >= t.pastBestFrom) cons.push('Getting older: his best years are behind him');

  // His numbers per 36 against the league at his position.
  let radar: Report['radar'] = null;
  const lg = leaguePer36(w, scale, wp.p.position);
  const mine = season && season.seconds / 60 >= t.radarMinutes ? per36(season) : null;
  if (lg && mine) {
    // Each axis: the league average at 0.6 of the way out; twice the average or more at the rim.
    const norm = (v: number, a: number) => (a > 0 ? Math.min(1.1, (0.6 * v) / a) : 0);
    radar = { axes: RADAR_AXES, his: mine.map((v, i) => norm(v, lg[i])), avg: lg.map(() => 0.6), mine, league: lg, note: `vs ${league.replace(/^the /, '')} ${wp.p.position}s` };
  }

  return {
    verdict: verdictOf(ab, pot, age, mid(seen.potential) - mid(seen.overall)),
    ability: { stars: ab, label: abilityLabel(ab, league) },
    potential: { stars: pot, label: potentialLabel(ab, pot, age, mid(seen.potential) - mid(seen.overall)) },
    pros: pros.slice(0, t.maxLines),
    cons: cons.slice(0, t.maxLines),
    radar,
    scale,
    exact: seen.exact,
  };
}

/** Your first team at a position, best first (by overall as your staff see them), with him in it if he is not yours. */
export function rankAtPosition(w: World, wp: WorldPlayer, overallOf: (x: WorldPlayer) => number): { id: string; value: number; him: boolean }[] {
  const me = w.human ? clubById(w, w.human.club) : undefined;
  if (!me) return [];
  const ids = me.roster.filter((id) => w.players[id].p.position === wp.p.position);
  if (!ids.includes(wp.p.id)) ids.push(wp.p.id);
  return ids
    .map((id) => ({ id, value: overallOf(w.players[id]), him: id === wp.p.id }))
    .sort((a, b) => b.value - a.value || (a.id < b.id ? -1 : 1));
}

export const POSITION_PLURAL: Record<Position, string> = { PG: 'point guards', SG: 'shooting guards', SF: 'small forwards', PF: 'power forwards', C: 'centres' };
