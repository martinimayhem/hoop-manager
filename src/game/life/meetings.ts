// Team meetings (slice L1 part 3, WORLD_SPEC §2.1; FM's team meeting): at most once a week, from the
// squad screen. The assistant reads the group first; you choose a positive, encouraging or
// challenging line, two or three of each, fitted to the situation (form, table, expectations);
// afterwards every player reacts with a face and a line, and his morale shows it. A tone that fits
// lifts the group; the wrong one, or the same tone a third meeting running, falls flat; players
// unhappy with their own minutes react less to a positive one. Decided by the world alone.

import { dayStamp } from '../season/contracts';
import { placeIn } from '../season/play';
import { clubById, competitionsOf } from '../world/query';
import type { World, WorldPlayer } from '../world/types';
import { clubExpect, isAmbitious, isHotHeaded, isProfessional, lastResults, lifeOf, moraleView, stepOf, withLife } from './life';
import { LIFE, MEETING } from './tuning';

export type MeetingTone = 'positive' | 'encourage' | 'challenge';
export const MEETING_TONES: MeetingTone[] = ['positive', 'encourage', 'challenge'];
export const MEETING_TONE_NAME: Record<MeetingTone, string> = { positive: 'Positive', encourage: 'Encourage', challenge: 'Challenge' };
export type Mood = 'confident' | 'steady' | 'struggling';

export interface MeetingView {
  mood: Mood;
  /** "8–1 · 2nd · won 4 of the last 5". */
  record: string;
  advice: string;
  /** The players who feel left out (unhappy with their minutes). */
  leftOut: string[];
  lines: Record<MeetingTone, string[]>;
  /** Why not now (held this week, or no season under way), or null. */
  closed: string | null;
}

export interface Reaction {
  id: string;
  value: number;
  line: string;
  before: string;
  after: string;
}

const surname = (wp: WorldPlayer) => wp.p.name.split(' ').slice(-1)[0];
const weekOf = (day: number) => Math.floor(Math.max(0, day) / 7);

/** The group's mood: its last five against what the club expects. */
export function moodOf(w: World, clubId: string): Mood {
  const r = lastResults(w, clubId);
  if (r.played < 3) return 'steady';
  const d = r.won / r.played - clubExpect(w, clubId);
  return d >= MEETING.moodGap ? 'confident' : d <= -MEETING.moodGap ? 'struggling' : 'steady';
}

/** Whether a meeting can be held now, and why not. */
export function meetingClosed(w: World): string | null {
  const p = w.play;
  if (!w.human || !p || p.phase !== 'regular') return 'Team meetings are held during the season';
  if (p.meeting && weekOf(p.meeting.day) === weekOf(p.day)) return 'You held one this week: the next from Saturday';
  return null;
}

export function meetingView(w: World): MeetingView {
  const me = clubById(w, w.human!.club)!;
  const mood = moodOf(w, me.id);
  const r = lastResults(w, me.id);
  const league = competitionsOf(w, me.id)[0];
  const place = league ? placeIn(w, league.id, me.id) : '';
  const rows = w.play?.games.filter((g) => g.score && !g.stage && (g.home === me.id || g.away === me.id)) ?? [];
  const won = rows.filter((g) => (g.home === me.id ? g.score![0] > g.score![1] : g.score![1] > g.score![0])).length;
  const record = `${won}–${rows.length - won}${place ? ` · ${place}` : ''} · won ${r.won} of the last ${r.played}`;
  const leftOut = me.roster.filter((id) => moraleView(w, w.players[id]).reasons.some((x) => x.key === 'minutes' && x.value < 0));
  const names = leftOut.slice(0, 2).map((id) => surname(w.players[id]));
  const who = names.length ? ` ${names.join(' and ')} ${names.length > 1 ? 'feel' : 'feels'} left out: a positive talk may not reach ${names.length > 1 ? 'them' : 'him'}.` : '';
  const advice =
    mood === 'confident'
      ? `"The group is confident. Keep it positive.${who}"`
      : mood === 'struggling'
        ? `"Heads are down after these results. Encourage them; praise won't ring true now, and a challenge could go either way.${who}"`
        : `"We're about where we should be. Encouragement or a challenge both fit.${who}"`;
  // The last game lost (for a challenge), the next opponent.
  const lost = [...rows].sort((a, b) => b.day - a.day).find((g) => (g.home === me.id ? g.score![0] < g.score![1] : g.score![1] < g.score![0]));
  const lostTo = lost ? clubById(w, lost.home === me.id ? lost.away : lost.home)?.city : null;
  const lines: Record<MeetingTone, string[]> =
    mood === 'confident'
      ? {
          positive: ["We're playing really well. I'm delighted: keep it going.", 'The way we play, nobody in this league wants to face us.'],
          encourage: ['Every one of you has played a part. The bench has been huge.', "Keep your heads. It's a long season and we've only started."],
          challenge: [place && place !== '1st' ? `${place} isn't good enough. I want us at the top.` : "Top isn't enough: I want us to run away with it.", lostTo ? `We lost focus in ${lostTo}. That can't happen again.` : "Don't get comfortable. Nothing is won yet."],
        }
      : mood === 'struggling'
        ? {
            positive: ['I like what I see. The results will come.', "We're better than the table says."],
            encourage: ["Stick together. We'll turn this around as a group.", 'Forget the last few games. One at a time from here.'],
            challenge: ["This isn't good enough. Everyone has to look at himself.", lostTo ? `What happened in ${lostTo} can't happen again.` : 'I want more fight, starting at practice.'],
          }
        : {
            positive: ["Good work, all of you. We're on the right track.", "I'm happy with the effort. Keep it up."],
            encourage: ['Keep building. Every week we get better.', 'Trust each other and the results follow.'],
            challenge: ['Steady is not enough. I want more from every one of you.', lostTo ? `Remember ${lostTo}. That's the standard we fell below.` : 'Raise the level at practice this week.'],
          };
  return { mood, record, advice, leftOut, lines, closed: meetingClosed(w) };
}

/** How one player takes a tone (before the same-tone check and the relationship). */
function takes(w: World, wp: WorldPlayer, tone: MeetingTone, mood: Mood): number {
  const t = MEETING;
  let v = t[mood][tone];
  const view = moraleView(w, wp);
  const leftOut = view.reasons.some((x) => x.key === 'minutes' && x.value < 0);
  if (tone === 'positive' && leftOut && v > 0) v *= t.leftOut;
  if (tone === 'challenge') {
    if (isHotHeaded(wp)) v = t.challengeHot;
    else {
      if (isProfessional(wp)) v += t.challengePro;
      if (isAmbitious(wp)) v += t.challengeAmbitious;
    }
  }
  if (tone === 'encourage' && (wp.morale === 'low' || wp.morale === 'very low')) v += t.encourageLow;
  return v;
}

function reactionLine(v: number, tone: MeetingTone, wp: WorldPlayer, flat: boolean, leftOut: boolean): string {
  if (flat) return 'Has heard it all before';
  if (v >= 5) return tone === 'challenge' ? 'Fired up: wants to prove it' : tone === 'encourage' ? 'Lifted: believes in the group' : 'Buzzing: enjoys the praise';
  if (v >= 2) return 'Nods along';
  if (v > -2) return leftOut && tone === 'positive' ? "Doesn't feel it's about him" : 'Unmoved';
  if (tone === 'challenge' && isHotHeaded(wp)) return 'Bristles: takes it personally';
  return tone === 'positive' ? "Doesn't buy it" : 'Looks annoyed';
}

/** The meeting is held: every first-team player reacts, and his morale shows it. */
export function holdMeeting(w: World, tone: MeetingTone): { w: World; reactions: Reaction[] } {
  if (meetingClosed(w)) throw new Error(meetingClosed(w)!);
  const me = clubById(w, w.human!.club)!;
  const mood = moodOf(w, me.id);
  const p = w.play!;
  const tones = p.meeting?.tones ?? [];
  const flat = tones.length >= MEETING.flatAfter && tones.slice(-MEETING.flatAfter).every((x) => x === tone);
  const now = dayStamp(w);
  let cur = w;
  const reactions: Reaction[] = [];
  for (const id of me.roster) {
    const wp = cur.players[id];
    const life = lifeOf(wp);
    const leftOut = moraleView(cur, wp).reasons.some((x) => x.key === 'minutes' && x.value < 0);
    let v = takes(cur, wp, tone, mood);
    // Your words count more with a good relationship.
    const k = LIFE.relWeightLow + ((LIFE.relWeightHigh - LIFE.relWeightLow) * life.rel) / 100;
    v = v >= 0 ? v * k : v * (2 - k);
    if (flat) v *= MEETING.flatFactor;
    v = Math.round(v * 10) / 10;
    const before = wp.morale;
    cur = withLife(cur, id, (l) => ({
      ...l,
      score: Math.max(0, Math.min(100, l.score + v * 0.5)),
      effects: v ? [...l.effects, { kind: 'meeting' as const, value: v, until: now + LIFE.talkDays, text: v > 0 ? `Lifted by the team meeting (${tone})` : `Unhappy with the team meeting (${tone})` }] : l.effects,
      events: [...l.events, { at: now, text: `Team meeting (${tone}): ${reactionLine(v, tone, wp, flat, leftOut).toLowerCase()}`, good: v >= 2 ? true : v <= -2 ? false : null, kind: 'meeting' as const }].slice(-6),
    }));
    reactions.push({ id, value: v, line: reactionLine(v, tone, wp, flat, leftOut), before, after: stepOf(lifeOf(cur.players[id]).score) });
  }
  cur = { ...cur, play: { ...cur.play!, meeting: { day: p.day, tones: [...tones, tone].slice(-4) } } };
  return { w: cur, reactions };
}
