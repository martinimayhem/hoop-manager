// The owner's fixes of 29 Nov 2026 to L1's player chats and Home's news: players ask to talk only
// when their role's minutes really are missing (roles by position, bands fitted to the engine and to
// the game's length), at most one player a week per club with the rest queued, messages in each
// player's own words, and cup news only of the club's own cup.

import { describe, expect, it } from 'vitest';
import { createWorld } from '../src/game/world/generate';
import { clubById, takeOver } from '../src/game/world/query';
import type { World, WorldPlayer } from '../src/game/world/types';
import { advance, finishGameDay, humanGameToday, inputFor, outputFrom, playInput, playOf, simulateInputs, startSeason } from '../src/game/season/play';
import { answerRequest, openDecisions, ovr } from '../src/game/season/contracts';
import { bandOf, lifeOf, rankRoles, roleOf, weeklyLife, withLife } from '../src/game/life/life';
import { answerChatsAuto, chatsToStart, requestText, say, voiceOf, weeklyChats } from '../src/game/life/chats';
import { LIFE } from '../src/game/life/tuning';
import { cupsOf } from '../src/game/season/post';

const base = createWorld(5);
const euroClub = base.competitions.find((c) => c.kind === 'nationalLeague' && c.country === 'NL' && c.tier === 1)!.clubs[0];
const usClub = base.competitions.find((c) => c.kind === 'usDivision')!.clubs[0];
const made = (club: string) => startSeason(takeOver(base, club));
const on = (w: World, day: number): World => ({ ...w, play: { ...w.play!, phase: 'regular', day, done: true } });
const played = (w: World, id: string, mins: number[]): World => ({ ...w, play: { ...w.play!, recent: { ...(w.play!.recent ?? {}), [id]: mins.map((m) => [m, 8, 3, 2, 0]) } } });
const set = (w: World, id: string, f: (wp: WorldPlayer) => WorldPlayer): World => ({ ...w, players: { ...w.players, [id]: f(w.players[id]) } });

describe('roles match how clubs play (owner, 29 Nov 2026)', () => {
  it('WHEN roles are set THEN the starters are the best player at each position, the star the best of them', () => {
    const w = made(euroClub);
    const club = clubById(w, euroClub)!;
    const roles = rankRoles(w, club);
    const starters = club.roster.filter((id) => roles.get(id) === 'starter' || roles.get(id) === 'star');
    expect(starters.length).toBe(5);
    for (const pos of ['PG', 'SG', 'SF', 'PF', 'C'] as const) {
      const atPos = club.roster.filter((id) => w.players[id].p.position === pos).sort((a, b) => ovr(w.players[b]) - ovr(w.players[a]));
      if (atPos.length) expect(starters).toContain(atPos[0]);
    }
  });
  it('WHEN a club plays 40-minute games (Europe) THEN every band is scaled by 40/48; 48-minute games (America) THEN as tuned (star 30+)', () => {
    const e = made(euroClub);
    const a = made(usClub);
    const eStar = e.players[clubById(e, euroClub)!.roster[0]];
    const aStar = a.players[clubById(a, usClub)!.roster[0]];
    expect(bandOf(a, aStar, 'star')).toEqual([30, 48]);
    expect(bandOf(e, eStar, 'star')).toEqual([25, 40]);
    expect(bandOf(a, aStar, 'sixth')).toEqual([12, 20]);
    expect(bandOf(e, eStar, 'sixth')).toEqual([10, 17]);
  });
});

describe('who asks to talk (WORLD_SPEC §2.1): below his band 3 weeks running AND morale okay or lower', () => {
  const w0 = on(made(euroClub), 70);
  const club = clubById(w0, euroClub)!;
  const starter = club.roster.find((id) => roleOf(w0, w0.players[id]) === 'starter')!;
  const weeks = (w: World, n: number) => {
    let x = w;
    for (let i = 0; i < n; i++) x = weeklyLife({ ...x, play: { ...x.play!, day: 70 + 7 * i } });
    return x;
  };
  it('WHEN he plays his band THEN he never asks', () => {
    const w = weeks(played(w0, starter, [27, 27, 27, 27, 27]), 4);
    expect(chatsToStart(w, new Set()).some((x) => x.id === starter)).toBe(false);
  });
  it('WHEN he is short 3 weeks running and okay or lower THEN he asks; WHEN his morale is good THEN he does not', () => {
    const short = weeks(played(w0, starter, [6, 6, 6, 6, 6]), LIFE.steps.length - 1);
    const low = withLife(short, starter, (l) => ({ ...l, score: 45 }));
    expect(chatsToStart(low, new Set()).some((x) => x.id === starter && x.topic === 'minutes')).toBe(true);
    const good = withLife(short, starter, (l) => ({ ...l, score: 70 }));
    expect(chatsToStart(good, new Set()).some((x) => x.id === starter)).toBe(false);
  });
});

describe('after a talk about minutes he lets it rest; how long depends on your answer (owner, 30 Nov 2026)', () => {
  const w0 = on(made(euroClub), 70);
  const id = clubById(w0, euroClub)!.roster.find((x) => roleOf(w0, w0.players[x]) === 'starter')!;
  const short = played(withLife(w0, id, (l) => ({ ...l, score: 40, shortWeeks: 3 })), id, [6, 6, 6, 6, 6]);
  const later = (w: World, days: number) => ({ ...w, play: { ...w.play!, day: 70 + days } });
  const asks = (w: World) => chatsToStart(w, new Set()).some((x) => x.id === id && x.topic === 'minutes');
  it('WHEN you told him to earn them THEN he does not ask again for 8 weeks; after that, still short, he does', () => {
    const told = say(short, id, 'minutes', 'm-firm').w;
    expect(asks(later(told, 35))).toBe(false);
    expect(asks(later(told, 49))).toBe(false);
    expect(asks(later(told, 56))).toBe(true);
  });
  it('WHEN you promised more minutes THEN he does not ask while the promise stands, nor while his minutes go up', () => {
    const promised = say(short, id, 'minutes', 'm-calm').w;
    expect(lifeOf(promised.players[id]).promises.some((p) => p.kind === 'minutes')).toBe(true);
    expect(asks(later(promised, 35))).toBe(false);
    // The promise over (not broken) and two months on: his minutes went up from 6 to 9, still short: he lets it rest.
    const over = withLife(promised, id, (l) => ({ ...l, promises: [] }));
    expect(asks(played(later(over, 63), id, [9, 9, 9, 9, 9]))).toBe(false);
    expect(asks(played(later(over, 63), id, [6, 6, 6, 6, 6]))).toBe(true);
  });
});

describe('at most one player-started chat a week per club, the most unhappy first (owner, 29 Nov 2026)', () => {
  it('WHEN three want to talk in the same week THEN one asks (the unhappiest) and the others wait; next week the next one', () => {
    let w = on(made(euroClub), 70);
    const ids = clubById(w, euroClub)!.roster.slice(0, 3);
    const scores = [35, 20, 30];
    ids.forEach((id, i) => (w = withLife(w, id, (l) => ({ ...l, score: scores[i], shortWeeks: 3 }))));
    for (const id of ids) w = played(w, id, [1, 1, 1, 1, 1]);
    const week1 = weeklyChats(w, new Set());
    const asked = playOf(week1).inbox.filter((i) => i.decision?.kind === 'chat');
    expect(asked.length).toBe(1);
    expect(asked[0].decision!.player).toBe(ids[1]);
    expect(playOf(week1).chatQueue?.[euroClub]?.map((q) => q.id)).toEqual([ids[2], ids[0]]);
    // Answered; a week later the next most unhappy asks.
    const answered = answerChatsAuto(week1);
    const week2 = weeklyChats({ ...answered, play: { ...answered.play!, day: 77 } }, new Set());
    const now = playOf(week2).inbox.filter((i) => i.decision?.kind === 'chat' && !i.decision.done);
    expect(now.map((i) => i.decision!.player)).toEqual([ids[2]]);
  });
  it('WHEN an AI club has several THEN its manager answers one a week too', () => {
    let w = on(made(euroClub), 70);
    const other = w.clubs.find((c) => c.id !== euroClub)!;
    for (const id of other.roster.slice(0, 3)) w = played(withLife(w, id, (l) => ({ ...l, score: 30, shortWeeks: 3 })), id, [1, 1, 1, 1, 1]);
    const next = weeklyChats(w, new Set());
    expect(playOf(next).chats?.[other.id]).toBe(1);
    expect(playOf(next).chatQueue?.[other.id]?.length).toBe(2);
  });
});

describe('his message is personal (owner, 29 Nov 2026)', () => {
  const w0 = on(made(euroClub), 70);
  const ids = clubById(w0, euroClub)!.roster;
  it('WHEN he asks THEN the message has his name, his minutes against his role, and his voice', () => {
    const id = ids[3];
    const w = played(w0, id, [4.5, 4.5, 4.5, 4.5, 4.5]);
    const text = requestText(w, id, 'minutes');
    expect(text).toContain(w.players[id].p.name);
    expect(text).toContain('4.5 minutes');
    expect(text).toContain(`${bandOf(w, w.players[id], roleOf(w, w.players[id]))[0]} or more`);
    const hot = set(w, id, (wp) => ({ ...wp, personality: { professionalism: 10, ambition: 10, loyalty: 10, temperament: 18 } }));
    const pro = set(w, id, (wp) => ({ ...wp, personality: { professionalism: 18, ambition: 10, loyalty: 10, temperament: 10 } }));
    expect(voiceOf(hot.players[id])).toBe('hot');
    expect(voiceOf(pro.players[id])).toBe('pro');
    expect(requestText(hot, id, 'minutes')).not.toBe(requestText(pro, id, 'minutes'));
  });
  it('WHEN every player of a squad asks about every topic THEN no two messages share a sentence', () => {
    let w = w0;
    ids.forEach((id, i) => (w = played(w, id, [i + 0.3, i + 0.3, i + 0.3, i + 0.3, i + 0.3])));
    const sentences = ids.flatMap((id) => (['minutes', 'promise', 'leave'] as const).flatMap((t) => requestText(w, id, t).split(/(?<=\.)\s+/)));
    const dup = sentences.filter((s, i) => sentences.indexOf(s) !== i);
    expect(dup).toEqual([]);
  });
});

describe('news only of competitions the club is in (owner, 29 Nov 2026)', () => {
  it('WHEN the cups are drawn THEN a Dutch club hears of the Dutch cup only, not the America Cup', async () => {
    let w: World = made(euroClub);
    const mine = cupsOf(w).filter((c) => c.clubs.includes(euroClub)).map((c) => c.name);
    const others = cupsOf(w).filter((c) => !c.clubs.includes(euroClub)).map((c) => c.name);
    for (let i = 0; i < 600 && playOf(w).day < 120 && !playOf(w).inbox.some((x) => x.kind === 'draw'); i++) {
      const r = await advance(w, simulateInputs, { mode: 'continue' });
      w = r.w;
      if (r.stop === 'decision') {
        for (const it of openDecisions(w)) if (it.decision?.kind === 'newContract') w = answerRequest(w, playOf(w).inbox.indexOf(it), 'refuse');
        w = answerChatsAuto(w);
      } else if (r.stop === 'moment') w = { ...w, play: { ...playOf(w), moment: null } };
      else if (r.stop === 'gameDay') {
        const g = humanGameToday(w)!;
        w = await finishGameDay(w, outputFrom(g.id, playInput(inputFor(w, g))), simulateInputs, 'simulate');
      } else if (r.stop === 'end') break;
    }
    const draws = playOf(w).inbox.filter((i) => i.kind === 'draw').map((i) => i.text);
    expect(draws.length).toBeGreaterThan(0);
    for (const t of draws) {
      expect(mine.some((n) => t.startsWith(n))).toBe(true);
      expect(others.some((n) => t.startsWith(n))).toBe(false);
    }
    expect(lifeOf(w.players[clubById(w, euroClub)!.roster[0]])).toBeDefined();
  }, 240_000);
});
