// Player chats (slice L1 part 3, WORLD_SPEC §2.1; FM's player interactions). He starts one (an inbox
// decision that blocks Continue) when he gets too few minutes, when you broke a promise, or when he
// wants to leave; you start one from his player page ("Talk to him"): praise or criticise his form,
// discuss his role, encourage him. Every answer has a tone (calm, firm, promise) and a likely effect
// shown before you choose; his personality and your relationship decide how it lands. The same tone
// three times running falls flat. Decided by the world alone (no dice), so the likely effect shown is
// the effect you get.

import { dayStamp } from '../season/contracts';
import type { InboxItem } from '../season/types';
import { clubById } from '../world/query';
import type { World, WorldPlayer } from '../world/types';
import { avgOf, bandOf, lowerFirst, roleAs, isAmbitious, isHotHeaded, isProfessional, lifeOf, moraleView, promise, promiseWhat, R, recentOf, roleOf, stepOf, withLife } from './life';
import { CHAT, LIFE } from './tuning';
import { ROLE_NAME, type LifePromise, type Role } from './types';

export type HisTopic = 'minutes' | 'promise' | 'leave';
export type YourTopic = 'praise' | 'criticise' | 'role' | 'encourage';
export type Topic = HisTopic | YourTopic;
export type Tone = 'calm' | 'firm' | 'promise';
export const TONE_NAME: Record<Tone, string> = { calm: 'Calm', firm: 'Firm', promise: 'Promise' };

export const TOPIC_NAME: Record<Topic, string> = {
  minutes: 'Not enough minutes',
  promise: 'A broken promise',
  leave: 'Wants to leave',
  praise: 'Praise his form',
  criticise: 'Criticise his form',
  role: 'Discuss his role',
  encourage: 'Encourage him',
};
export const YOUR_TOPICS: YourTopic[] = ['praise', 'criticise', 'role', 'encourage'];

/** What an answer does: morale (its value over about three weeks), the relationship, a promise or a new role. */
interface Outcome {
  value: number;
  /** His reply. */
  reply: string;
  promise?: Omit<LifePromise, 'made' | 'from' | 'until' | 'state' | 'misses'>;
  role?: Role;
}

export interface Answer {
  id: string;
  tone: Tone;
  /** Your words. */
  say: string;
  /** The likely effect, in words, and its tone for the screen. */
  effect: string;
  mood: 'good' | 'warn' | 'bad';
  outcome: Outcome;
}

export interface Chat {
  topic: Topic;
  /** His opening words (he started it), or yours. */
  opening: string;
  his: boolean;
  answers: Answer[];
}

// ---------------------------------------------------------------------------
// His situation

/** Form: his last games' points against his season's (+1 good, −1 bad, 0 as usual). */
export function formOf(w: World, wp: WorldPlayer): { form: -1 | 0 | 1; pts: number } {
  const r = recentOf(w, wp.p.id).filter((x) => x[R.min] > 0);
  if (r.length < 3) return { form: 0, pts: 0 };
  const pts = avgOf(r, R.pts);
  const per = avgOf(r, R.pts) / Math.max(1, avgOf(r, R.min));
  const season = w.play?.stats ? Object.values(w.play.stats).reduce((a, t) => { const s = t[wp.p.id]; if (s) { a.p += s[2]; a.m += s[1] / 60; } return a; }, { p: 0, m: 0 }) : { p: 0, m: 0 };
  const base = season.m > 0 ? season.p / season.m : per;
  const ratio = base > 0 ? per / base : 1;
  return { form: ratio >= 1 + CHAT.formShare ? 1 : ratio <= 1 - CHAT.formShare ? -1 : 0, pts };
}

const lastName = (wp: WorldPlayer) => wp.p.name.split(' ').slice(-1)[0];
const up = (r: Role): Role | null => ({ bench: 'rotation', prospect: 'rotation', rotation: 'sixth', sixth: 'starter', starter: 'star', star: null } as Record<Role, Role | null>)[r];
const down = (r: Role): Role | null => ({ star: 'starter', starter: 'sixth', sixth: 'rotation', rotation: 'bench', bench: null, prospect: null } as Record<Role, Role | null>)[r];

/** Your next game (for "you start against …"). */
function nextGame(w: World): { id: number; vs: string; name: string } | null {
  const me = w.human?.club;
  const p = w.play;
  if (!me || !p) return null;
  const g = p.games.filter((x) => !x.off && !x.score && (x.home === me || x.away === me)).sort((a, b) => a.day - b.day)[0];
  if (!g) return null;
  const vs = g.home === me ? g.away : g.home;
  return { id: g.id, vs, name: clubById(w, vs)?.name ?? 'them' };
}

// ---------------------------------------------------------------------------
// How it lands: personality, relationship, the same tone again

/** Your words count more with a good relationship: positives × 0.7–1.3, negatives the other way. */
function weigh(v: number, rel: number): number {
  const k = LIFE.relWeightLow + ((LIFE.relWeightHigh - LIFE.relWeightLow) * rel) / 100;
  return v >= 0 ? v * k : v * (2 - k);
}

/** Firmness works on professionals and backfires on hot tempers (WORLD_SPEC §2.1). */
function firm(wp: WorldPlayer, base: number): number {
  if (isHotHeaded(wp)) return CHAT.firmHot;
  if (isProfessional(wp)) return base + CHAT.firmPro;
  return base;
}

/** The likely effect in words. */
function effectWords(v: number, extra: string[]): { effect: string; mood: Answer['mood'] } {
  const t = CHAT;
  const word = v >= t.big ? 'Morale ++' : v >= t.small ? 'Morale +' : v <= -t.big ? 'Morale −−' : v <= -t.small ? 'Morale −' : 'Little effect';
  return { effect: [word, ...extra].join(' · '), mood: v >= t.small ? 'good' : v <= -t.small ? 'bad' : 'warn' };
}

function answer(w: World, wp: WorldPlayer, id: string, tone: Tone, say: string, raw: number, reply: string, notes: string[] = [], extra: Partial<Outcome> = {}): Answer {
  const life = lifeOf(wp);
  const tones = life.tones ?? [];
  // The same tone a third time running falls flat (WORLD_SPEC §2.1).
  const flat = tones.length >= CHAT.flatAfter && tones.slice(-CHAT.flatAfter).every((t) => t === tone);
  let v = weigh(raw, life.rel);
  if (flat) v *= CHAT.flatFactor;
  const n = flat ? [...notes, 'falls flat: you keep taking this line'] : notes;
  if (extra.promise) n.push(`a promise: ${lowerFirst(promiseWhat(extra.promise as LifePromise, w))}`);
  if (extra.role) n.push(`his role becomes ${ROLE_NAME[extra.role].toLowerCase()}`);
  const { effect, mood } = effectWords(v, n);
  return { id, tone, say, effect, mood, outcome: { value: Math.round(v * 10) / 10, reply: flat ? `"${flatReply(tone)}"` : reply, ...extra } };
}
const flatReply = (tone: Tone) => (tone === 'firm' ? 'You keep saying that, coach.' : tone === 'promise' ? 'More promises. We’ll see.' : 'I’ve heard it before.');

// ---------------------------------------------------------------------------
// The topics

export function chatFor(w: World, id: string, topic: Topic): Chat {
  const wp = w.players[id];
  const t = CHAT;
  const role = roleOf(w, wp);
  const [lo] = bandOf(w, wp, role);
  const view = moraleView(w, wp);
  const mins = view.minutes;
  const amb = isAmbitious(wp);
  const pro = isProfessional(wp);
  const hot = isHotHeaded(wp);
  const loyal = wp.personality.loyalty >= LIFE.loyal;
  const next = nextGame(w);
  const f = formOf(w, wp);
  const answers: Answer[] = [];
  let opening = '';
  let his = false;

  switch (topic) {
    case 'minutes': {
      his = true;
      opening = openingFor(w, wp, 'minutes');
      const want = Math.max(lo, Math.round((mins ?? 0) + t.minutesStep));
      answers.push(answer(w, wp, 'm-calm', 'calm', '"You\'re important to us. Your minutes will go up as the season goes on."', t.promiseCalm, '"Alright. I\'ll hold you to that."', ['he accepts, for now'], { promise: { kind: 'minutes', minutes: want, source: 'chat' } }));
      answers.push(answer(w, wp, 'm-role', 'calm', `"The team needs you ${role === 'bench' ? 'ready off the bench' : 'in your role'}. That's your part, and it matters."`, amb ? t.dismissAmbitious : t.dismiss, amb ? '"That\'s not good enough for me."' : '"Fine. I\'ll be ready."', amb ? ['ambitious players dislike this'] : []));
      answers.push(answer(w, wp, 'm-firm', 'firm', '"Then show me in training. Minutes are earned every day."', firm(wp, t.firmBase), hot ? '"Are you serious? I\'ve earned them already."' : pro ? '"Understood. You\'ll see it."' : '"…Okay."', [pro && !hot ? 'professional players respond well' : '', hot ? 'he is short-tempered: risky' : ''].filter(Boolean)));
      if (next) answers.push(answer(w, wp, 'm-start', 'promise', `"Play well this week and you start against ${next.name}."`, t.promiseBig, '"That\'s all I ask. Thank you, coach."', [], { promise: { kind: 'start', game: next.id, vs: next.vs, source: 'chat' } }));
      break;
    }
    case 'promise': {
      his = true;
      const broken = lifeOf(wp).promises.filter((p) => p.state === 'broken').slice(-1)[0];
      opening = openingFor(w, wp, 'promise');
      if (broken && broken.kind !== 'start') answers.push(answer(w, wp, 'p-fix', 'promise', '"You\'re right. I\'ll put it right, starting now."', t.promiseCalm, '"Last chance, coach."', ['a second chance'], { promise: { ...broken, source: 'chat' } as LifePromise }));
      answers.push(answer(w, wp, 'p-calm', 'calm', '"Things changed. The team has to come first, and I\'m sorry."', pro ? t.sorryPro : t.sorry, pro ? '"I get it. I don\'t like it."' : '"Sorry doesn\'t give me minutes."'));
      answers.push(answer(w, wp, 'p-firm', 'firm', '"I make the decisions here. You\'ll play when I say so."', hot ? t.firmHot : pro ? t.bossPro : t.boss, hot ? '"Then we have a problem."' : '"Right."', hot ? ['he is short-tempered: risky'] : []));
      break;
    }
    case 'leave': {
      his = true;
      opening = openingFor(w, wp, 'leave');
      answers.push(answer(w, wp, 'l-calm', 'calm', '"You\'re part of our plans. Give it a few weeks and it will turn."', loyal ? t.stayLoyal : t.stay, loyal ? '"This club means a lot to me. I\'ll try."' : '"A few weeks. Then we talk again."'));
      const bigger = up(role);
      if (bigger) answers.push(answer(w, wp, 'l-role', 'promise', `"You'll get a bigger role: ${ROLE_NAME[bigger].toLowerCase()}. You have my word."`, t.promiseBig, '"Then I\'ll stay and show you."', [], { promise: { kind: 'role', role: bigger, source: 'chat' } }));
      answers.push(answer(w, wp, 'l-firm', 'firm', '"You signed a contract. You\'ll honour it."', hot ? t.firmHot : pro ? t.bossPro : t.boss, hot ? '"We\'ll see about that."' : '"…I will. For now."', hot ? ['he is short-tempered: risky'] : []));
      break;
    }
    case 'praise': {
      opening = `You ask ${lastName(wp)} in to talk about his form.`;
      const v = f.form < 0 ? t.hollow : f.form > 0 ? t.praiseGood : t.praiseOk;
      answers.push(answer(w, wp, 'pr-calm', 'calm', '"You\'ve been excellent lately. Keep it up."', v, f.form < 0 ? '"…Thanks. I know I haven\'t been great."' : '"Thanks, coach. I feel good out there."', f.form < 0 ? ['praise in bad form rings hollow'] : []));
      answers.push(answer(w, wp, 'pr-firm', 'firm', '"Good. Now I want even more from you."', f.form < 0 ? t.hollow : amb || pro ? t.pushAmbitious : t.praiseOk, amb || pro ? '"You\'ll get it."' : '"I\'m giving all I have."', amb || pro ? ['ambitious and professional players like a push'] : []));
      break;
    }
    case 'criticise': {
      opening = `You ask ${lastName(wp)} in to talk about his form.`;
      const unfair = f.form > 0;
      answers.push(answer(w, wp, 'cr-calm', 'calm', '"Your form has dipped. What can we do about it together?"', unfair ? t.unfair : pro ? t.helpPro : t.help, unfair ? '"Dipped? I\'ve been one of our best."' : '"I\'ll do extra work. Thanks for asking."', unfair ? ['his form is good: unfair'] : []));
      answers.push(answer(w, wp, 'cr-firm', 'firm', '"Your form isn\'t good enough. I expect better."', unfair ? t.unfairFirm : firm(wp, t.firmBase + 1), hot ? '"Maybe look at the others first."' : unfair ? '"That\'s just wrong."' : '"You\'re right. It won\'t happen again."', [unfair ? 'his form is good: unfair' : '', hot ? 'he is short-tempered: risky' : pro ? 'professional players respond well' : ''].filter(Boolean)));
      break;
    }
    case 'role': {
      opening = `You ask ${lastName(wp)} in to talk about his role. He is ${ROLE_NAME[role].toLowerCase()} now${mins !== null ? `, ${mins.toFixed(1)} minutes a game` : ''}.`;
      const bigger = up(role);
      const smaller = down(role);
      if (bigger) answers.push(answer(w, wp, 'ro-up', 'promise', `"I see you as ${bigger === 'star' ? 'our star player' : `a ${ROLE_NAME[bigger].toLowerCase()}`} from now on."`, amb ? t.promiseBig + 2 : t.promiseBig, '"That\'s what I wanted to hear."', [], { promise: { kind: 'role', role: bigger, source: 'chat' } }));
      answers.push(answer(w, wp, 'ro-same', 'calm', '"Your role stays as it is. Here\'s why it matters to us."', mins !== null && mins < lo ? (amb ? t.dismissAmbitious : t.dismiss) : t.small, mins !== null && mins < lo ? '"Then give me the minutes it says."' : '"Fair enough."'));
      if (smaller) answers.push(answer(w, wp, 'ro-down', 'firm', `"I'm moving you to ${smaller === 'bench' ? 'the bench' : `a ${ROLE_NAME[smaller].toLowerCase()}`}."`, amb ? t.demoteAmbitious : t.demote, amb ? '"You\'re making a mistake."' : '"If that\'s what you think."', ['he will expect fewer minutes'], { role: smaller }));
      break;
    }
    case 'encourage': {
      opening = `You ask ${lastName(wp)} in for a word of encouragement.`;
      answers.push(answer(w, wp, 'en-calm', 'calm', '"Everyone has spells like this. I believe in you."', f.form < 0 || view.target < LIFE.base ? t.encourageLow : t.encourageOk, f.form < 0 ? '"That means a lot, coach."' : '"Thanks. I\'m fine, really."'));
      answers.push(answer(w, wp, 'en-firm', 'firm', '"Work your way out of it. Stay professional and it comes back."', firm(wp, t.encourageOk), hot ? '"I don\'t need a lecture."' : '"I will."', [pro && !hot ? 'professional players respond well' : '', hot ? 'he is short-tempered: risky' : ''].filter(Boolean)));
      break;
    }
  }
  return { topic, opening, his, answers };
}

// ---------------------------------------------------------------------------
// Saying it

export interface Said {
  w: World;
  reply: string;
  /** His morale step before and after. */
  before: string;
  after: string;
  value: number;
}

/** You answer: morale moves now (half of it) and over about three weeks; the relationship; any promise or role. */
export function say(w: World, id: string, topic: Topic, answerId: string): Said {
  const chat = chatFor(w, id, topic);
  const a = chat.answers.find((x) => x.id === answerId);
  if (!a) throw new Error(`No answer ${answerId}`);
  const now = dayStamp(w);
  const before = w.players[id].morale;
  const v = a.outcome.value;
  const good = v >= CHAT.small ? true : v <= -CHAT.small ? false : null;
  let next = withLife(w, id, (life) => {
    const score = Math.max(0, Math.min(100, life.score + v * CHAT.now));
    const rel = Math.max(0, Math.min(100, life.rel + (good === true ? CHAT.relGood : good === false ? CHAT.relBad : 0)));
    const text = `${TOPIC_NAME[topic]}: ${good === true ? 'went well' : good === false ? 'went badly' : 'little came of it'}`;
    return {
      ...life,
      score,
      rel,
      tones: [...(life.tones ?? []), a.tone].slice(-CHAT.flatAfter),
      lastChat: now,
      ...(topic === 'minutes' || topic === 'role' ? { minutesTalk: { at: now, mins: recentOf(w, id).length ? avgOf(recentOf(w, id), R.min) : 0 } } : {}),
      effects: v ? [...life.effects, { kind: 'chat' as const, value: v, until: now + LIFE.talkDays, text: v > 0 ? `${a.effect.includes('promise') ? 'Pleased with your promise' : 'Pleased with your talk'} (${topicShort(topic)})` : `Upset by your talk (${topicShort(topic)})` }] : life.effects,
      events: [...life.events, { at: now, text, good, kind: 'chat' as const }].slice(-6),
      ...(a.outcome.role ? { role: a.outcome.role } : {}),
    };
  });
  if (a.outcome.promise) next = promise(next, id, a.outcome.promise.kind === 'start' ? { ...a.outcome.promise, from: now, until: now + 30 } : a.outcome.promise);
  // His request answered (a chat he started).
  const p = next.play;
  if (p && chat.his) next = { ...next, play: { ...p, inbox: p.inbox.map((i) => (i.decision?.kind === 'chat' && i.decision.player === id && !i.decision.done ? { ...i, decision: { ...i.decision, done: 'talk' as const } } : i)) } };
  return { w: next, reply: a.outcome.reply, before, after: stepOf(lifeOf(next.players[id]).score), value: v };
}
const topicShort = (t: Topic) => TOPIC_NAME[t].toLowerCase();

/** Whether you can talk to him now (one chat a week), and why not. */
export function canTalk(w: World, wp: WorldPlayer): string | null {
  if (!w.human || wp.club !== w.human.club || wp.status !== 'club') return 'Only your own first-team players';
  const last = lifeOf(wp).lastChat;
  if (last !== undefined && dayStamp(w) - last < CHAT.everyDays) return 'You talked this week: again from next week';
  return null;
}

// ---------------------------------------------------------------------------
// He asks to see you (the week's checks), and AI clubs answer their own players

/** His open request to talk, if any. */
export function openChat(w: World, id: string): (InboxItem & { decision: { kind: 'chat'; topic: HisTopic } }) | undefined {
  return w.play?.inbox.find((i) => i.decision?.kind === 'chat' && i.decision.player === id && !i.decision.done) as never;
}

/** Players who want a word this week (after the weekly update): too few minutes, a broken promise, wanting to leave. */
export function chatsToStart(w: World, broke: Set<string>): { id: string; topic: HisTopic }[] {
  const out: { id: string; topic: HisTopic }[] = [];
  for (const club of w.clubs)
    for (const id of club.roster) {
      const topic = wantsToTalk(w, id, broke);
      if (topic) out.push({ id, topic });
    }
  return out;
}

/** Why he wants a word now, or null (WORLD_SPEC §2.1): asked or talked to in the last four weeks: not again yet. */
function wantsToTalk(w: World, id: string, broke: Set<string>): HisTopic | null {
  const wp = w.players[id];
  const life = lifeOf(wp);
  if (life.lastChat !== undefined && dayStamp(w) - life.lastChat < CHAT.askEveryDays) return null;
  const step = stepOf(life.score);
  if (broke.has(id)) return 'promise';
  if ((life.lowWeeks ?? 0) >= CHAT.leaveWeeks) return 'leave';
  if ((life.shortWeeks ?? 0) >= CHAT.shortWeeks && (step === 'okay' || step === 'low' || step === 'very low') && !restingMinutes(w, wp)) return 'minutes';
  return null;
}

/** He has had his talk about minutes and lets it rest: a promise still stands, it was recent, or his minutes are going up since. */
function restingMinutes(w: World, wp: WorldPlayer): boolean {
  const now = dayStamp(w);
  const life = lifeOf(wp);
  if (life.promises.some((p) => (p.kind === 'minutes' || p.kind === 'start' || p.kind === 'role') && p.state !== 'broken' && p.until >= now)) return true;
  const t = life.minutesTalk;
  if (!t) return false;
  if (now - t.at < CHAT.minutesAgainDays) return true;
  const recent = recentOf(w, wp.p.id);
  return recent.length > 0 && avgOf(recent, R.min) >= t.mins + CHAT.risingBy;
}

/**
 * Each week, per club, at most one player starts a chat (owner, 29 Nov 2026): the most unhappy of
 * those who want one; the others wait their turn in a queue (a broken promise is remembered there),
 * and drop out once their reason has gone. Yours goes to your inbox (a decision); an AI club's manager
 * answers his at once.
 */
export function weeklyChats(w: World, broke: Set<string>): World {
  const me = w.human?.club;
  let cur = w;
  const counts = { ...(w.play?.chats ?? {}) };
  const queues: Record<string, { id: string; topic: HisTopic }[]> = {};
  const fresh = new Map(chatsToStart(w, broke).map((x) => [x.id, x.topic]));
  for (const club of w.clubs) {
    const waiting = (w.play?.chatQueue?.[club.id] ?? []).filter((q) => club.roster.includes(q.id));
    const byId = new Map<string, HisTopic>();
    // Still wanting it: a queued broken promise stays; minutes and leaving only while the reason lasts.
    for (const q of waiting) if (q.topic === 'promise' || wantsToTalk(w, q.id, new Set()) === q.topic) byId.set(q.id, q.topic);
    for (const id of club.roster) {
      const t = fresh.get(id);
      if (t && (t === 'promise' || !byId.has(id))) byId.set(id, t);
    }
    if (club.id === me) for (const id of [...byId.keys()]) if (openChat(cur, id)) byId.delete(id);
    if (!byId.size) continue;
    const order = [...byId.entries()].sort((a, b) => lifeOf(w.players[a[0]]).score - lifeOf(w.players[b[0]]).score || (a[0] < b[0] ? -1 : 1));
    const [[id, topic], ...rest] = order;
    if (rest.length) queues[club.id] = rest.map(([qid, qt]) => ({ id: qid, topic: qt }));
    counts[club.id] = (counts[club.id] ?? 0) + 1;
    if (club.id === me) {
      const p = cur.play!;
      cur = { ...cur, play: { ...p, inbox: [...p.inbox, { day: Math.max(0, p.day), kind: 'decision', text: requestText(cur, id, topic), decision: { kind: 'chat', player: id, topic } }] } };
      // Asked: not again until you have talked.
      cur = withLife(cur, id, (l) => ({ ...l, lastChat: dayStamp(cur) }));
    } else cur = aiAnswers(cur, id, topic);
  }
  return cur.play ? { ...cur, play: { ...cur.play, chats: counts, chatQueue: queues } } : cur;
}

// ---------------------------------------------------------------------------
// His words: personal (his name, his minutes against his role or the promise), in his own voice

type Voice = 'ambitious' | 'hot' | 'pro' | 'loyal' | 'plain';
/** The trait that speaks loudest in him. */
export function voiceOf(wp: WorldPlayer): Voice {
  const p = wp.personality;
  const traits: [Voice, number][] = [
    ['hot', p.temperament >= LIFE.hotTemper ? p.temperament : 0],
    ['ambitious', p.ambition >= LIFE.traitHigh ? p.ambition : 0],
    ['pro', p.professionalism >= LIFE.professional ? p.professionalism : 0],
    ['loyal', p.loyalty >= LIFE.loyal ? p.loyalty : 0],
  ];
  const top = traits.sort((a, b) => b[1] - a[1])[0];
  return top[1] > 0 ? top[0] : 'plain';
}

/** What he has had: minutes and starts over his last games, against his role's band. */
function factsOf(w: World, wp: WorldPlayer) {
  const role = roleOf(w, wp);
  const [lo] = bandOf(w, wp, role);
  const r = recentOf(w, wp.p.id);
  const m = avgOf(r, R.min);
  const starts = r.reduce((s, x) => s + x[R.started], 0);
  const club = wp.club ? clubById(w, wp.club) : undefined;
  return { role, lo, m: m.toFixed(1), n: r.length, starts, club: club?.name ?? 'this club', first: wp.p.name.split(' ')[0], next: nextGame(w)?.name };
}

/** The inbox message when he asks to see you: who, why in numbers, and a sentence in his voice. */
export function requestText(w: World, id: string, topic: HisTopic): string {
  const wp = w.players[id];
  const f = factsOf(w, wp);
  const v = voiceOf(wp);
  const roleWord = lowerFirst(ROLE_NAME[f.role]);
  if (topic === 'minutes') {
    const fact = `${wp.p.name} has played ${f.m} minutes a game in his last ${f.n} games; ${roleAs(f.role)} he expects ${f.lo} or more.`;
    const voice: Record<Voice, string> = {
      ambitious: `${f.first} thinks he should be playing a bigger part at ${f.club} and wants you to tell him how.`,
      hot: `${f.first} is angry: he started ${f.starts} of those ${f.n} games and wants it sorted now.`,
      pro: `${f.first} asks what he has to do in training to earn more than ${f.m} minutes.`,
      loyal: `${f.first} loves ${f.club}, but ${f.m} minutes a game is not enough for a ${roleWord}.`,
      plain: `${f.first} would like a word${f.next ? ` before the game against ${f.next}` : ' this week'}.`,
    };
    return `${fact} ${voice[v]}`;
  }
  if (topic === 'promise') {
    const p = lifeOf(wp).promises.filter((x) => x.state === 'broken').slice(-1)[0];
    const what = p ? lowerFirst(promiseWhat(p, w)) : 'what you said';
    const fact = `${wp.p.name} says you broke your promise to him (${what})${p?.note ? `: ${p.note}` : ''}.`;
    const voice: Record<Voice, string> = {
      ambitious: `${f.first} wants to know whether ${f.club} still sees him as a ${roleWord}.`,
      hot: `${f.first} is furious and wants to know why your word on ${what} meant nothing.`,
      pro: `${f.first} accepts that plans change, but wants you to explain it about ${what}.`,
      loyal: `${f.first} trusted you on ${what} and is hurt that it came to nothing.`,
      plain: `${f.first} wants to talk about ${what} with you.`,
    };
    return `${fact} ${voice[v]}`;
  }
  const negatives = moraleView(w, wp).reasons.filter((r) => r.value < 0).sort((a, b) => a.value - b.value).slice(0, 2).map((r) => lowerFirst(r.text));
  const weeks = lifeOf(wp).lowWeeks ?? 0;
  const fact = `${wp.p.name} has been very unhappy for ${weeks} weeks${negatives.length ? `: ${negatives.join('; ')}` : ''}.`;
  const voice: Record<Voice, string> = {
    ambitious: `${f.first} thinks his career needs a move away from ${f.club}.`,
    hot: `${f.first} says he has had enough of ${f.club} after ${weeks} bad weeks.`,
    pro: `${f.first} asks, quietly, to talk about his future after ${weeks} hard weeks.`,
    loyal: `${f.first} never wanted to leave ${f.club}, but after ${weeks} weeks he is thinking about it.`,
    plain: `${f.first} wants to talk about leaving ${f.club}.`,
  };
  return `${fact} ${voice[v]}`;
}

/** His opening words in the chat, in his voice. */
function openingFor(w: World, wp: WorldPlayer, topic: HisTopic): string {
  const f = factsOf(w, wp);
  const v = voiceOf(wp);
  const roleWord = lowerFirst(ROLE_NAME[f.role]);
  if (topic === 'minutes') {
    const say: Record<Voice, string> = {
      ambitious: `Coach, ${f.m} minutes a game? I didn't come to ${f.club} to sit. A ${roleWord} plays ${f.lo} or more, and I can do more than that.`,
      hot: `${f.m} minutes. Seriously? I've started ${f.starts} of the last ${f.n}. I want answers, coach, and I want them now.`,
      pro: `Coach, I'm on ${f.m} minutes a game and a ${roleWord} should get ${f.lo}. Tell me what I need to do and I'll do it.`,
      loyal: `I love this club, coach, you know that. But ${f.m} minutes a game isn't enough for a ${roleWord}.`,
      plain: `Coach, can we talk about my minutes? ${f.m} a game, and a ${roleWord} should be playing ${f.lo} or more.`,
    };
    return `"${say[v]}"`;
  }
  if (topic === 'promise') {
    const p = lifeOf(wp).promises.filter((x) => x.state === 'broken').slice(-1)[0];
    const what = p ? lowerFirst(promiseWhat(p, w)) : 'something';
    const say: Record<Voice, string> = {
      ambitious: `You told me: ${what}. It didn't happen. Do you still see me as a ${roleWord} here?`,
      hot: `You promised me: ${what}. That was a lie. Why should I ever believe you again?`,
      pro: `You promised me: ${what}. It didn't happen. I'd like to understand why.`,
      loyal: `I trusted you on ${what}, coach. It hurts that it came to nothing.`,
      plain: `You promised me: ${what}. That didn't happen. Why should I believe you now?`,
    };
    return `"${say[v]}"`;
  }
  const say: Record<Voice, string> = {
    ambitious: `I need to think about my career, coach. I don't see it going anywhere at ${f.club}.`,
    hot: `I've had enough. I want out of ${f.club}.`,
    pro: `Coach, I've given everything, but I'm not happy. I think it's time to talk about my future.`,
    loyal: `It hurts to say it, coach. ${f.club} is my club, but I'm not happy any more.`,
    plain: `I'm not happy here, coach. I think it's time for me to move on.`,
  };
  return `"${say[v]}"`;
}
/**
 * An AI club's manager answers: the best likely effect without a promise. Its rotation never changes
 * for one (the lab showed AI promises in chats broke two times in three, again and again), so AI clubs
 * make promises only in contract talks (part 4).
 */
export function aiAnswers(w: World, id: string, topic: Topic): World {
  const chat = chatFor(w, id, topic);
  const allowed = chat.answers.filter((a) => !a.outcome.promise);
  const pick = [...(allowed.length ? allowed : chat.answers)].sort((a, b) => b.outcome.value - a.outcome.value)[0];
  return say(w, id, topic, pick.id).w;
}

/** Headless runs: your open chats answered with the calmest answer offered (scripts and tests). */
export function answerChatsAuto(w: World): World {
  let cur = w;
  for (const item of (cur.play?.inbox ?? []).filter((i) => i.decision?.kind === 'chat' && !i.decision.done)) {
    const d = item.decision as { player: string; topic: HisTopic };
    const chat = chatFor(cur, d.player, d.topic);
    const pick = chat.answers.find((a) => a.tone === 'calm' && !a.outcome.promise) ?? chat.answers[0];
    cur = say(cur, d.player, d.topic, pick.id).w;
  }
  return cur;
}
