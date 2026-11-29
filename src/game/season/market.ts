// Player lists outside your club (GAME_FLOW §6.4, WORLD_SPEC §6; FM's Player Search): what you know
// about a player (knowledge, and so how wide his ranges are), his seasons per game (exact: stats are
// public), the filters, his strengths and weaknesses, and whom to compare him with.

import { ATTRIBUTE_GROUPS, type AttrKey } from '../scouting';
import { clubById, competitionsOf } from '../world/query';
import type { World, WorldPlayer } from '../world/types';
import { canPay, ovr, type Prospect } from './contracts';
import { seasonLine } from './play';
import { STAT_KEYS } from './types';

export type Knowledge = 'Good' | 'Some' | 'Little';

/** Range half-widths before scouts (W8): own league ±2, own region ±4, anyone else ±6. */
export const KNOWLEDGE_HALF: Record<Knowledge, number> = { Good: 2, Some: 4, Little: 6 };

/** Where he plays (a free agent: where he last played, else his country). */
function homeClub(wp: WorldPlayer): string | undefined {
  return wp.club ?? [...(wp.career ?? [])].reverse().find((c) => c.club)?.club;
}

/** What your club knows about a player: Good (your own league), Some (your region), Little (elsewhere). */
export function knowledge(w: World, wp: WorldPlayer): Knowledge {
  const me = w.human?.club;
  if (!me) return 'Little';
  const clubId = homeClub(wp);
  const mine = competitionsOf(w, me).filter((c) => c.kind !== 'cup');
  if (clubId && mine.some((c) => c.clubs.includes(clubId))) return 'Good';
  const region = clubId ? clubById(w, clubId)?.region : w.clubs.find((c) => c.country === wp.nationality)?.region;
  return region && region === clubById(w, me)?.region ? 'Some' : 'Little';
}

/** The widest a range may be for him (narrower still for well-known players: scouting.ts). */
export const rangeHalf = (w: World, wp: WorldPlayer) => KNOWLEDGE_HALF[knowledge(w, wp)];

/** One season per game, exact. */
export interface PerGame {
  season: number;
  club: string;
  gp: number;
  min: number;
  pts: number;
  reb: number;
  ast: number;
  stl: number;
  blk: number;
  fg: number | null;
  tp: number | null;
  ft: number | null;
}

const K = (k: (typeof STAT_KEYS)[number]) => 1 + STAT_KEYS.indexOf(k);
const pct = (m: number, a: number) => (a > 0 ? (100 * m) / a : null);

function fromTotals(season: number, club: string, t: number[]): PerGame | null {
  const g = t[0];
  if (!g) return null;
  return {
    season,
    club,
    gp: g,
    min: t[K('seconds')] / 60 / g,
    pts: t[K('pts')] / g,
    reb: (t[K('oreb')] + t[K('dreb')]) / g,
    ast: t[K('ast')] / g,
    stl: t[K('stl')] / g,
    blk: t[K('blk')] / g,
    fg: pct(t[K('fgm')], t[K('fga')]),
    tp: pct(t[K('tpm')], t[K('tpa')]),
    ft: pct(t[K('ftm')], t[K('fta')]),
  };
}

/** This season so far (if he has played), as a per-game line. */
export function thisSeason(w: World, wp: WorldPlayer): PerGame | null {
  const s = seasonLine(w, wp.p.id);
  if (!s || !s.games) return null;
  const t = [s.games, ...STAT_KEYS.map((k) => s[k])];
  return fromTotals(w.season, wp.club ?? '', t);
}

/** His seasons, newest first: this one (when under way) and the past ones from his career. */
export function seasons(w: World, wp: WorldPlayer, n = 3): PerGame[] {
  const out: PerGame[] = [];
  const now = w.play && w.play.phase !== 'before' ? thisSeason(w, wp) : null;
  if (now) out.push(now);
  for (const c of [...(wp.career ?? [])].reverse()) {
    const line = fromTotals(c.season, c.club, c.t);
    if (line) out.push(line);
  }
  return out.slice(0, n);
}

/** The season a list shows: this one once it is under way, else the last one. */
export function lastLine(w: World, wp: WorldPlayer): PerGame | null {
  return seasons(w, wp, 1)[0] ?? null;
}

/** The list's filters (GAME_FLOW §6.4). */
export interface MarketFilter {
  pos: 'All' | 'PG' | 'SG' | 'SF' | 'PF' | 'C';
  age: 'any' | 'u25' | '25-30' | 'o30';
  /** Demand within your budget or cap room (on by default). */
  affordable: boolean;
  /** Players who won't consider you (hidden by default). */
  showWont: boolean;
}

export const DEFAULT_FILTER: MarketFilter = { pos: 'All', age: 'any', affordable: true, showWont: false };

export interface MarketRow {
  wp: WorldPlayer;
  p: Prospect;
}

/** The rows a filter keeps, and how many were hidden because they won't consider you. */
export function filterRows(w: World, rows: MarketRow[], f: MarketFilter): { rows: MarketRow[]; wont: number } {
  const me = clubById(w, w.human!.club)!;
  let wont = 0;
  const out = rows.filter(({ wp, p }) => {
    if (f.pos !== 'All' && wp.p.position !== f.pos) return false;
    const age = w.season - wp.born;
    if (f.age === 'u25' && age >= 25) return false;
    if (f.age === '25-30' && (age < 25 || age > 30)) return false;
    if (f.age === 'o30' && age <= 30) return false;
    if (f.affordable && p.interest.band !== 'wont' && !canPay(w, me, wp, p.demand)) return false;
    if (p.interest.band === 'wont') {
      wont++;
      if (!f.showWont) return false;
    }
    return true;
  });
  return { rows: out, wont };
}

const LABEL: Record<AttrKey, string> = Object.fromEntries(ATTRIBUTE_GROUPS.flatMap((g) => g.attrs.map((a) => [a.key, a.label]))) as Record<AttrKey, string>;

/** His 2–3 strengths and weaknesses: his best and worst attributes (as you see them: the middle of each range). */
export function strengths(values: Record<AttrKey, number>): { good: string[]; bad: string[] } {
  const all = (Object.keys(LABEL) as AttrKey[]).map((k) => ({ k, v: values[k] })).sort((a, b) => b.v - a.v);
  const good = all.filter((a) => a.v >= 65).slice(0, 3).map((a) => LABEL[a.k]);
  const bad = [...all].reverse().filter((a) => a.v <= 55).slice(0, 3).map((a) => LABEL[a.k]);
  return { good: good.length ? good : [LABEL[all[0].k]], bad: bad.length ? bad : [LABEL[all[all.length - 1].k]] };
}

/** Whom to compare him with: your best player at his position, else your best player. */
export function comparePartner(w: World, wp: WorldPlayer): WorldPlayer | null {
  const me = w.human ? clubById(w, w.human.club) : undefined;
  if (!me) return null;
  const squad = me.roster.map((id) => w.players[id]).filter((x) => x.p.id !== wp.p.id);
  const same = squad.filter((x) => x.p.position === wp.p.position);
  const pool = same.length ? same : squad;
  return pool.sort((a, b) => ovr(b) - ovr(a))[0] ?? null;
}
