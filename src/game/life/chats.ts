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
import { avgOf, bandOf, lowerFirst, isAmbitious, isHotHeaded, isProfessional, lifeOf, moraleView, promise, promiseWhat, R, recentOf, roleOf, stepOf, withLife } from './life';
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
  const short = (): string => (mins !== null ? `${Math.round(mins)} minutes a game` : 'These minutes');

  switch (topic) {
    case 'minutes': {
      his = true;
      opening = `"Coach, I didn't come here to sit. ${short()} isn't me. I can do more for this team, and I think you know it."`;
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
      const what = broken ? lowerFirst(promiseWhat(broken, w)) : 'something';
      opening = `"You promised me: ${what}. That didn't happen. Why should I believe you now?"`;
      if (broken && broken.kind !== 'start') answers.push(answer(w, wp, 'p-fix', 'promise', '"You\'re right. I\'ll put it right, starting now."', t.promiseCalm, '"Last chance, coach."', ['a second chance'], { promise: { ...broken, source: 'chat' } as LifePromise }));
      answers.push(answer(w, wp, 'p-calm', 'calm', '"Things changed. The team has to come first, and I\'m sorry."', pro ? t.sorryPro : t.sorry, pro ? '"I get it. I don\'t like it."' : '"Sorry doesn\'t give me minutes."'));
      answers.push(answer(w, wp, 'p-firm', 'firm', '"I make the decisions here. You\'ll play when I say so."', hot ? t.firmHot : pro ? t.bossPro : t.boss, hot ? '"Then we have a problem."' : '"Right."', hot ? ['he is short-tempered: risky'] : []));
      break;
    }
    case 'leave': {
      his = true;
      opening = '"I\'m not happy here, coach. I think it\'s time for me to move on."';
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
  const now = dayStamp(w);
  for (const club of w.clubs)
    for (const id of club.roster) {
      const wp = w.players[id];
      const life = lifeOf(wp);
      if (life.lastChat !== undefined && now - life.lastChat < CHAT.askEveryDays) continue;
      const step = stepOf(life.score);
      if (broke.has(id)) out.push({ id, topic: 'promise' });
      else if ((life.lowWeeks ?? 0) >= CHAT.leaveWeeks) out.push({ id, topic: 'leave' });
      else if ((life.shortWeeks ?? 0) >= CHAT.shortWeeks && (step === 'okay' || step === 'low' || step === 'very low')) out.push({ id, topic: 'minutes' });
    }
  return out;
}

/** Each week: your players' requests go to your inbox (decisions); AI clubs' managers answer theirs at once. */
export function weeklyChats(w: World, broke: Set<string>): World {
  const me = w.human?.club;
  let cur = w;
  const counts = { ...(w.play?.chats ?? {}) };
  for (const { id, topic } of chatsToStart(w, broke)) {
    const wp = cur.players[id];
    counts[wp.club!] = (counts[wp.club!] ?? 0) + 1;
    if (wp.club === me) {
      if (openChat(cur, id)) continue;
      const p = cur.play!;
      cur = { ...cur, play: { ...p, inbox: [...p.inbox, { day: Math.max(0, p.day), kind: 'decision', text: `${wp.p.name} wants to talk to you: ${TOPIC_NAME[topic].toLowerCase()}.`, decision: { kind: 'chat', player: id, topic } }] } };
      // Asked: not again until you have talked.
      cur = withLife(cur, id, (l) => ({ ...l, lastChat: dayStamp(cur) }));
    } else cur = aiAnswers(cur, id, topic);
  }
  return cur.play ? { ...cur, play: { ...cur.play, chats: counts } } : cur;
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
