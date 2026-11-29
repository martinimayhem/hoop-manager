// Slice L1 part 3 (WORLD_SPEC §2.1): player chats and team meetings.

import { describe, expect, it } from 'vitest';
import { createWorld } from '../src/game/world/generate';
import { clubById, takeOver } from '../src/game/world/query';
import type { World, WorldPlayer } from '../src/game/world/types';
import { startSeason } from '../src/game/season/play';
import { openDecisions, ovr } from '../src/game/season/contracts';
import { lifeOf, moraleView, weeklyLife, withLife } from '../src/game/life/life';
import { canTalk, chatFor, chatsToStart, openChat, say, weeklyChats } from '../src/game/life/chats';
import { holdMeeting, meetingClosed, moodOf } from '../src/game/life/meetings';
import { CHAT, LIFE, MEETING } from '../src/game/life/tuning';

const made = (() => {
  const w = createWorld(5);
  const club = w.competitions.find((c) => c.kind === 'nationalLeague' && c.region === 'europe' && c.tier === 1)!.clubs[0];
  return { w: startSeason(takeOver(w, club)), club };
})();
const CLUB = made.club;
const on = (w: World, day: number): World => ({ ...w, play: { ...w.play!, phase: 'regular', day, done: true } });
const ranked = (w: World) => [...clubById(w, CLUB)!.roster].sort((a, b) => ovr(w.players[b]) - ovr(w.players[a]) || (a < b ? -1 : 1));
const set = (w: World, id: string, f: (wp: WorldPlayer) => WorldPlayer): World => ({ ...w, players: { ...w.players, [id]: f(w.players[id]) } });
const calm = (w: World, id: string) => set(w, id, (wp) => ({ ...wp, personality: { professionalism: 10, ambition: 10, loyalty: 10, temperament: 10 } }));
const played = (w: World, id: string, mins: number[], pts = 10): World => ({ ...w, play: { ...w.play!, recent: { ...(w.play!.recent ?? {}), [id]: mins.map((m) => [m, pts, 3, 2, 0]) } } });
/** The club wins `won` of its last five (so the meeting has a mood). */
function results(w: World, won: number): World {
  const games = [...w.play!.games];
  games.filter((g) => !g.stage && (g.home === CLUB || g.away === CLUB)).slice(0, 5).forEach((g, i) => {
    games[g.id] = { ...g, score: (g.home === CLUB) === i < won ? [100, 90] : [90, 100] };
  });
  return { ...w, play: { ...w.play!, games } };
}

describe('chats he starts (WORLD_SPEC §2.1)', () => {
  const id = ranked(made.w)[1];
  it('WHEN a player is below his minutes 3 weeks running and morale okay or lower THEN he asks to talk: a decision that blocks Continue', () => {
    let w = played(on(made.w, 70), id, [8, 8, 8, 8, 8]);
    for (let week = 0; week < CHAT.shortWeeks; week++) w = weeklyLife({ ...w, play: { ...w.play!, day: 70 + 7 * week } });
    expect(lifeOf(w.players[id]).shortWeeks).toBeGreaterThanOrEqual(CHAT.shortWeeks);
    w = withLife(w, id, (l) => ({ ...l, score: 45 }));
    expect(chatsToStart(w, new Set()).some((x) => x.id === id && x.topic === 'minutes')).toBe(true);
    const asked = weeklyChats(w, new Set());
    expect(openChat(asked, id)?.decision.topic).toBe('minutes');
    expect(openDecisions(asked).length).toBeGreaterThan(0);
  });
  it('WHEN a promise broke this week THEN he asks to talk about it; WHEN you answer THEN the decision is done', () => {
    const w = weeklyChats(on(made.w, 70), new Set([id]));
    expect(openChat(w, id)?.decision.topic).toBe('promise');
    const chat = chatFor(w, id, 'promise');
    const after = say(w, id, 'promise', chat.answers[0].id).w;
    expect(openChat(after, id)).toBeUndefined();
  });
  it("WHEN an AI club's player asks THEN his manager answers at once (no inbox), and the chat is counted", () => {
    const other = made.w.clubs.find((c) => c.id !== CLUB)!;
    const pid = other.roster[0];
    const w = weeklyChats(on(made.w, 70), new Set([pid]));
    expect(w.play!.inbox.some((i) => i.decision?.player === pid)).toBe(false);
    expect(w.play!.chats?.[other.id]).toBe(1);
    expect(lifeOf(w.players[pid]).events.some((e) => e.kind === 'chat')).toBe(true);
  });
});

describe('answers land as their likely effect said (WORLD_SPEC §2.1)', () => {
  const id = ranked(made.w)[2];
  const base = calm(played(on(made.w, 70), id, [12, 12, 12, 12, 12]), id);

  it('WHEN you choose an answer THEN his morale moves the way its likely effect said (+ up, − down), and it lasts three weeks', () => {
    for (const topic of ['minutes', 'praise', 'criticise', 'role', 'encourage'] as const) {
      for (const a of chatFor(base, id, topic).answers) {
        const r = say(base, id, topic, a.id);
        const before = lifeOf(base.players[id]).score;
        const after = lifeOf(r.w.players[id]).score;
        if (a.mood === 'good') expect(after, `${topic} ${a.id}`).toBeGreaterThan(before);
        if (a.mood === 'bad') expect(after, `${topic} ${a.id}`).toBeLessThan(before);
        const eff = lifeOf(r.w.players[id]).effects.at(-1);
        if (a.outcome.value) expect(eff?.until).toBe(2026 * 365 + 70 + LIFE.talkDays);
      }
    }
  });
  it('WHEN you are firm THEN a professional responds well and a hot temper badly', () => {
    const pro = set(base, id, (wp) => ({ ...wp, personality: { ...wp.personality, professionalism: 17 } }));
    const hot = set(base, id, (wp) => ({ ...wp, personality: { ...wp.personality, temperament: 17 } }));
    const firm = (w: World) => chatFor(w, id, 'minutes').answers.find((a) => a.tone === 'firm')!;
    expect(firm(pro).mood).toBe('good');
    expect(firm(hot).mood).toBe('bad');
  });
  it('WHEN you praise him in bad form THEN it rings hollow', () => {
    const w = played(base, id, [30, 30, 30, 30, 30], 1);
    const season = { ...w.play!.stats, x: { [id]: [20, 20 * 30 * 60, 300, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } };
    const cold = { ...w, play: { ...w.play!, stats: season } };
    const praise = chatFor(cold, id, 'praise').answers.find((a) => a.tone === 'calm')!;
    expect(praise.mood).toBe('bad');
    expect(praise.effect).toMatch(/hollow/);
  });
  it('WHEN you take the same tone a third time running THEN it falls flat', () => {
    let w = base;
    const values: number[] = [];
    for (let i = 0; i < 3; i++) {
      const a = chatFor(w, id, 'encourage').answers.find((x) => x.tone === 'calm')!;
      values.push(a.outcome.value);
      if (i === 2) expect(a.effect).toMatch(/falls flat/);
      w = say(w, id, 'encourage', a.id).w;
    }
    expect(Math.abs(values[2])).toBeLessThan(Math.abs(values[0]) * 0.5);
  });
  it('WHEN an answer makes a promise THEN it is stored and checked; WHEN the talk went well THEN the relationship grows', () => {
    const a = chatFor(base, id, 'minutes').answers.find((x) => x.outcome.promise && x.outcome.promise.kind === 'minutes')!;
    const r = say(base, id, 'minutes', a.id).w;
    expect(lifeOf(r.players[id]).promises.some((p) => p.kind === 'minutes')).toBe(true);
    expect(lifeOf(r.players[id]).rel).toBe(lifeOf(base.players[id]).rel + CHAT.relGood);
  });
  it('WHEN you talked to him this week THEN not again until next week', () => {
    const r = say(base, id, 'praise', chatFor(base, id, 'praise').answers[0].id).w;
    expect(canTalk(r, r.players[id])).toMatch(/this week/);
    expect(canTalk({ ...r, play: { ...r.play!, day: 70 + CHAT.everyDays } }, r.players[id])).toBeNull();
  });
});

describe('team meetings (WORLD_SPEC §2.1)', () => {
  const base = on(made.w, 70);
  it('WHEN the group is struggling THEN encouragement lifts it and a positive talk falls flat; every player reacts', () => {
    const w = results(base, 0);
    expect(moodOf(w, CLUB)).toBe('struggling');
    const enc = holdMeeting(w, 'encourage');
    const pos = holdMeeting(w, 'positive');
    const sum = (r: { reactions: { value: number }[] }) => r.reactions.reduce((s, x) => s + x.value, 0);
    expect(enc.reactions.length).toBe(clubById(w, CLUB)!.roster.length);
    expect(sum(enc)).toBeGreaterThan(sum(pos));
    expect(Math.max(...pos.reactions.map((x) => x.value))).toBeLessThanOrEqual(MEETING.struggling.positive * LIFE.relWeightHigh + 0.01);
  });
  it('WHEN the group is confident THEN a positive talk lifts it; players short of minutes take it less', () => {
    const w0 = results(base, 5);
    expect(moodOf(w0, CLUB)).toBe('confident');
    const short = ranked(w0)[0];
    const w = played(w0, short, [2, 2, 2, 2, 2]);
    expect(moraleView(w, w.players[short]).reasons.some((r) => r.key === 'minutes' && r.value < 0)).toBe(true);
    const r = holdMeeting(w, 'positive');
    const his = r.reactions.find((x) => x.id === short)!.value;
    const others = r.reactions.filter((x) => x.id !== short && !moraleView(w, w.players[x.id]).reasons.some((y) => y.key === 'minutes' && y.value < 0));
    expect(Math.max(...others.map((x) => x.value))).toBeGreaterThan(his);
    expect(others.every((x) => x.value > 0)).toBe(true);
  });
  it('WHEN a meeting was held this week THEN no other; WHEN the same tone a third meeting running THEN it falls flat', () => {
    let w = results(base, 5);
    w = holdMeeting(w, 'positive').w;
    expect(meetingClosed(w)).toMatch(/this week/);
    w = holdMeeting({ ...w, play: { ...w.play!, day: 77 } }, 'positive').w;
    const third = holdMeeting({ ...w, play: { ...w.play!, day: 84 } }, 'positive');
    expect(third.reactions.every((x) => /heard it all/.test(x.line))).toBe(true);
  });
});
