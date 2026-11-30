// Contract talks, as in FM (WORLD_SPEC §7.4, slice L1 part 4): one screen for re-signing, a new deal at
// any time and free agents. Stage 1 agrees promises (role, position, start, minutes); stage 2 the terms
// (wage, years, signing bonus, raise, playoff bonus, release clause or option). He values the whole
// package against his demand over the same years: yes, a counter-offer in words, or no; each proposal
// below his ask costs patience, and at zero he walks away. Interest and demand stay as in §7.1
// (contracts.ts). The owner's answers of 30 Nov 2026 fill in what §7.4 leaves open (role wanted,
// options, release clause, position and start).

import type { Position } from '../../engine/types';
import { isAmbitious, isHotHeaded, isProfessional, promise, rankRoles, withLife } from '../life/life';
import { ROLE_NAME, type Role } from '../life/types';
import { money, tidy, MAX_CONTRACT } from '../world/money';
import { clubById } from '../world/query';
import type { Contract, World, WorldClub, WorldPlayer } from '../world/types';
import type { InboxItem } from './types';
import {
  ageAt,
  canPay,
  clubLevel,
  dayStamp,
  Market,
  minimumDeal,
  newContract,
  offseasonOf,
  ovr,
  prospect,
  sign,
  SQUAD,
  talksClosed,
  TUNING,
  underContract,
  type Answer,
  type Talk,
} from './contracts';

/** The numbers of contract talks (WORLD_SPEC §7.4 and the owner's answers of 30 Nov 2026). All to tune. */
export const TALKS = {
  /** A smaller role than he wants raises his demand: one step, two or more. */
  roleUp: [0, 0.15, 0.35],
  /** Proposals he puts up with: 4, +1 for a professional (15+), −1 for a hot temper (15+). */
  patience: 4,
  /** Below his ask costs 1; a lowball (under askFrom of it) costs 2. */
  costClose: 1,
  costLow: 2,
  /** He walked away: no talks for this many days (or the rest of this window). */
  walkDays: 30,
  /** Raise: 0–8% a year in steps of 1%. */
  raiseMax: 0.08,
  /** Release clause (budget system): his ask is this many times his yearly demand; each half-demand lower raises his demand 5%. */
  clauseTimes: 3,
  clauseStep: 0.5,
  clausePer: 0.05,
  /** Options: a team option year counts half for him; a player option adds 5% of a year's wage. */
  teamOptionValue: 0.5,
  playerOptionValue: 0.05,
  /** Expected bonuses count half. */
  bonusShare: 0.5,
};

const ORDER: Role[] = ['star', 'starter', 'sixth', 'rotation', 'bench'];
const stepOfRole = (r: Role) => (r === 'prospect' ? 4 : ORDER.indexOf(r));

/** How he sees himself: "He sees himself in the rotation". */
const SEES: Record<Role, string> = { star: 'as the star of the team', starter: 'as a starter', sixth: 'as the sixth man', rotation: 'in the rotation', bench: 'coming off the bench', prospect: 'as a prospect who plays' };

export type Start = 'now' | 'next';
export interface Agreed {
  role: Role;
  position: Position;
  start: Start;
  /** A minutes promise (a game), optional. */
  minutes: number | null;
}
export interface Terms {
  wage: number;
  years: number;
  /** Signing bonus, paid this season. */
  bonus: number;
  /** Yearly raise, 0–0.08. */
  raise: number;
  /** Playoff bonus a season (0: none). */
  playoff: number;
  /** Release clause (budget system; 0: none). */
  release: number;
  /** Option on the last year (cap system). */
  option: 'team' | 'player' | null;
}
/** The talks with one player, kept between visits (his patience lasts the talks). */
export interface Negotiation {
  stage: 'promises' | 'terms';
  agreed?: Agreed;
  patience: number;
  max: number;
  /** His last words. */
  words: string;
  /** Your last proposal and his answer. */
  last?: Terms;
  answer?: 'yes' | 'counter' | 'no';
  done?: 'signed' | 'walked';
}

// ---------------------------------------------------------------------------
// What he wants

/** His role in your squad by the position rule (him included), one step higher if ambitious (owner, 30 Nov 2026). */
export function wantedRole(w: World, wp: WorldPlayer, clubId: string): Role {
  const club = clubById(w, clubId)!;
  const roster = club.roster.includes(wp.p.id) ? club.roster : [...club.roster, wp.p.id];
  const place = rankRoles(w, { ...club, roster }).get(wp.p.id) ?? 'bench';
  if (!isAmbitious(wp)) return place;
  const i = stepOfRole(place);
  return i > 0 ? ORDER[i - 1] : place;
}

/** How many steps smaller the agreed role is than the one he wants (ambition 6 or less takes one step lower). */
export function stepsDown(wp: WorldPlayer, wanted: Role, agreed: Role): number {
  const raw = stepOfRole(agreed) - stepOfRole(wanted);
  return Math.max(0, raw - (wp.personality.ambition <= 6 ? 1 : 0));
}

/** His second position (the neighbour his height suits): "He also plays SG". */
export function secondPosition(w: World, wp: WorldPlayer): Position {
  const P: Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];
  const i = P.indexOf(wp.p.position);
  if (i === 0) return 'SG';
  if (i === 4) return 'PF';
  const avg = (pos: Position) => {
    let s = 0;
    let n = 0;
    for (const x of Object.values(w.players)) if (x.p.position === pos) (s += x.p.heightCm), n++;
    return n ? s / n : 0;
  };
  return wp.p.heightCm >= avg(wp.p.position) ? P[i + 1] : P[i - 1];
}

/** Proposals he puts up with (3–5). */
export function patienceOf(wp: WorldPlayer): number {
  return TALKS.patience + (isProfessional(wp) ? 1 : 0) - (isHotHeaded(wp) ? 1 : 0);
}

/** Everything the talks need about him and your club. */
export function situation(w: World, id: string) {
  const me = w.human!.club;
  const club = clubById(w, me)!;
  const wp = w.players[id];
  const m = new Market(w);
  const p = prospect(m, wp, me);
  const own = wp.club === me && wp.status === 'club';
  const under = underContract(wp, me);
  const current = under ? wp.contract!.wage : 0;
  const budget = club.moneySystem === 'budget';
  // Release clause: he asks for one at clubs outside the Big League; he insists when reluctant.
  const asksClause = budget && clubLevel(w, me) !== 'blE';
  const clauseAsk = asksClause ? tidy(TALKS.clauseTimes * p.demand) : 0;
  const [lo, hi] = TUNING.years[club.moneySystem];
  return {
    me,
    club,
    wp,
    p,
    own,
    under,
    current,
    budget,
    asksClause,
    clauseAsk,
    clauseLocked: asksClause && p.interest.band === 'reluctant',
    years: [lo, hi] as [number, number],
    wanted: wantedRole(w, wp, me),
    second: secondPosition(w, wp),
    /** Next season possible: your own player under contract during a season. */
    canStartNext: under && !!w.play && w.play.phase !== 'before',
  };
}
export type Situation = ReturnType<typeof situation>;

// ---------------------------------------------------------------------------
// Valuing a package

/** His yearly ask after the promises and the release clause. */
export function yearlyAsk(s: Situation, agreed: Agreed, t: Pick<Terms, 'release'>): number {
  let k = 1 + TALKS.roleUp[Math.min(2, stepsDown(s.wp, s.wanted, agreed.role))];
  if (s.asksClause && t.release < s.clauseAsk) k *= 1 + TALKS.clausePer * Math.ceil((s.clauseAsk - t.release) / (TALKS.clauseStep * s.p.demand) - 1e-9);
  return Math.max(s.current, Math.min(MAX_CONTRACT, s.p.demand * k));
}

/** What the package is worth to him: the wages with raises, the signing bonus, half the expected bonuses, the option. */
export function valueOf(t: Terms): number {
  let v = 0;
  let wage = t.wage;
  for (let y = 0; y < t.years; y++) {
    v += y === t.years - 1 && t.option === 'team' ? wage * TALKS.teamOptionValue : wage;
    wage *= 1 + t.raise;
  }
  if (t.option === 'player') v += t.wage * TALKS.playerOptionValue;
  return v + t.bonus + TALKS.bonusShare * t.playoff * t.years;
}

/** The wage-weight of a package (what one dollar of yearly wage is worth to him over the deal). */
function wageWeight(t: Terms): number {
  return valueOf({ ...t, wage: 1, bonus: 0, playoff: 0 });
}

const up = (x: number) => {
  const step = x >= 1e6 ? 10_000 : 1_000;
  return Math.ceil(x / step) * step;
};

export interface Reply {
  answer: Answer;
  kind: 'yes' | 'counter' | 'no';
  /** Package value against his ask over the same years. */
  ratio: number;
  /** In his words. */
  words: string;
  /** One line for the likely answer. */
  line: string;
  /** Patience it costs. */
  cost: number;
  /** His counter-offer: the wage he'd take with your other terms, or your wage with a bigger signing bonus. */
  counter?: { wage: number; bonus: number };
  /** Can't even be proposed (money, a full squad). */
  blocked?: string;
}

/** His answer to a proposal (shown before you propose; WORLD_SPEC §7.4 step 3). */
export function replyTo(w: World, s: Situation, agreed: Agreed, t: Terms): Reply {
  const name = s.wp.p.name.split(' ')[0];
  const ask = yearlyAsk(s, agreed, t);
  const need = ask * t.years;
  const value = valueOf(t);
  const ratio = need > 0 ? value / need : 1;
  const thisSeason = (agreed.start === 'next' ? s.current : t.wage) + t.bonus;
  const closed = talksClosed(w, s.wp, s.me);
  if (closed) return { answer: 'no', kind: 'no', ratio, words: `"${cap(closed)}."`, line: `He won't talk: ${closed}.`, cost: 0, blocked: closed };
  if (s.p.interest.band === 'wont') return { answer: 'no', kind: 'no', ratio, words: `"${cap(s.p.interest.reason)}."`, line: `Won't consider your club: ${s.p.interest.reason}.`, cost: 0, blocked: s.p.interest.reason };
  if (s.wp.status === 'free' && offseasonOf(w)?.step !== 'free') return { answer: 'no', kind: 'no', ratio, words: '', line: 'Free agents sign before the season (free agency).', cost: 0, blocked: 'free agents sign before the season' };
  if (!s.own && s.club.roster.length >= SQUAD) return { answer: 'no', kind: 'no', ratio, words: '', line: `Your squad is full (${SQUAD}).`, cost: 0, blocked: 'your squad is full' };
  if (!canPay(w, s.club, s.wp, thisSeason))
    return { answer: 'no', kind: 'no', ratio, words: '', line: s.club.moneySystem === 'cap' ? 'No cap room for this this season.' : 'Over your wage budget this season.', cost: 0, blocked: 'the club can’t afford it' };
  if (s.under && t.wage < s.current)
    return { answer: 'no', kind: 'no', ratio, words: `"I won't take less than the ${money(s.current)} I earn now."`, line: 'No: he won’t take less than he earns now.', cost: TALKS.costClose };
  if (ratio >= 1 - 1e-9) return { answer: 'yes', kind: 'yes', ratio, words: `"That works for me. Let's sign it."`, line: 'He will accept.', cost: 0 };
  const rest = need - t.bonus - TALKS.bonusShare * t.playoff * t.years;
  const counter = { wage: Math.min(MAX_CONTRACT, up(rest / wageWeight(t))), bonus: up(t.bonus + (need - value)) };
  if (ratio >= TUNING.askFrom) {
    const bonusWay = `${money(t.wage)} with a ${money(counter.bonus)} signing bonus`;
    return {
      answer: 'ask',
      kind: 'counter',
      ratio,
      counter,
      cost: TALKS.costClose,
      words: `"${money(t.wage)} is a little low for a player of my level. We're close, though: ${money(counter.wage)}, or ${bonusWay}."`,
      line: `Counter-offer: about ${money(counter.wage)}. He'd accept ${bonusWay}.`,
    };
  }
  return {
    answer: 'no',
    kind: 'no',
    ratio,
    counter,
    cost: TALKS.costLow,
    words: `"That's not a serious offer. ${name} is worth about ${money(ask)} a year."`,
    line: `No: far below his ask (about ${money(ask)} a year). Costs extra patience.`,
  };
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

// ---------------------------------------------------------------------------
// The talks

/** Where the terms start: his ask on a plain deal, his clause, years by his age. */
export function firstTerms(w: World, s: Situation, agreed: Agreed): Terms {
  const age = ageAt(w, s.wp);
  const years = Math.min(s.years[1], Math.max(s.years[0], age <= 26 ? 3 : age <= 30 ? 2 : 1));
  const release = s.budget ? (s.asksClause ? s.clauseAsk : newContract(w, s.club, s.wp, s.p.demand, years).buyout ?? 0) : 0;
  const t: Terms = { wage: 0, years, bonus: 0, raise: 0, playoff: 0, release, option: null };
  return { ...t, wage: Math.max(minimumDeal(s.club), up(yearlyAsk(s, agreed, t))) };
}

/** The promises he expects at first: the role he wants, his own position, from now. */
export function firstPromises(s: Situation): Agreed {
  return { role: s.wanted, position: s.wp.p.position, start: 'now', minutes: null };
}

/** "Assistant: suggest an offer": the cheapest package he is likely to accept (a plain wage, his clause). */
export function suggest(s: Situation, agreed: Agreed, t: Terms): Terms {
  const plain: Terms = { ...t, bonus: 0, raise: 0, playoff: 0, option: null, release: s.asksClause ? Math.max(t.release, s.clauseAsk) : t.release };
  return { ...plain, wage: Math.max(minimumDeal(s.club), s.current, up(yearlyAsk(s, agreed, plain))) };
}

function talkOf(w: World, id: string): Talk | undefined {
  return (offseasonOf(w)?.talks ?? w.play?.talks ?? {})[id];
}
function setTalk(w: World, id: string, talk: Talk): World {
  const o = offseasonOf(w);
  if (o) return { ...w, play: { ...w.play!, offseason: { ...o, talks: { ...o.talks, [id]: talk }, letGo: o.letGo.filter((x) => x !== id) } } };
  return { ...w, play: { ...w.play!, talks: { ...(w.play!.talks ?? {}), [id]: talk } } };
}

/** The talks under way with him, if any. */
export function negotiationOf(w: World, id: string): Negotiation | undefined {
  const n = talkOf(w, id)?.n;
  return n && !n.done ? n : undefined;
}

/** The talks with him as they stand or ended (signed, walked out). */
export function talksWith(w: World, id: string): Negotiation | undefined {
  return talkOf(w, id)?.n;
}

/** Talks open: stage 1, his patience full, his opening words. */
export function openTalks(w: World, id: string): World {
  if (negotiationOf(w, id)) return w;
  const s = situation(w, id);
  const max = patienceOf(s.wp);
  const first = s.wp.p.name.split(' ')[0];
  const words = `"Before we talk money: ${first} wants to know where he fits. He sees himself ${SEES[s.wanted]}."`;
  const n: Negotiation = { stage: 'promises', patience: max, max, words };
  return setTalk(w, id, { ...(talkOf(w, id) ?? { wage: 0, years: 0, answer: 'no', reason: '' }), n });
}

/** He walks away: no talks for 30 days (or the rest of this window). */
function walkOut(w: World, id: string, words: string): World {
  const wp = w.players[id];
  const cur: World = { ...w, players: { ...w.players, [id]: { ...wp, deal: { ...wp.deal, walked: dayStamp(w) + TALKS.walkDays } } } };
  const t = talkOf(cur, id)!;
  return setTalk(cur, id, { ...t, answer: 'no', reason: 'he walked out of talks', n: { ...t.n!, patience: 0, words, done: 'walked' } });
}

/** Stage 1 agreed: on to the terms, or (an ambitious player offered two roles below what he wants) he ends the talks. */
export function agreePromises(w: World, id: string, agreed: Agreed): World {
  const s = situation(w, id);
  const n = negotiationOf(w, id) ?? negotiationOf(openTalks(w, id), id)!;
  const base = negotiationOf(w, id) ? w : openTalks(w, id);
  if (isAmbitious(s.wp) && stepOfRole(agreed.role) - stepOfRole(s.wanted) >= 2)
    return walkOut(base, id, `"${ROLE_NAME[agreed.role]}? I didn't come here to sit and watch. We're done."`);
  const steps = stepsDown(s.wp, s.wanted, agreed.role);
  const words =
    steps === 0
      ? `"Good. That's the role I wanted. Now the money."`
      : `"${ROLE_NAME[agreed.role]} isn't what I had in mind. If that's the role, the money has to make up for it."`;
  return setTalk(base, id, { ...talkOf(base, id)!, n: { ...n, stage: 'terms', agreed, words } });
}

/** Back to the promises (they can still change; patience stays as it is). */
export function backToPromises(w: World, id: string): World {
  const n = negotiationOf(w, id);
  if (!n) return w;
  return setTalk(w, id, { ...talkOf(w, id)!, n: { ...n, stage: 'promises' } });
}

/** You walk away: the talks end, no hard feelings (open them again any time). */
export function leaveTalks(w: World, id: string): World {
  const t = talkOf(w, id);
  if (!t?.n) return w;
  const rest = { ...t };
  delete rest.n;
  return setTalk(w, id, rest);
}

/** Your proposal: he signs, counters or says no; each proposal below his ask costs patience; at zero he walks. */
export function propose(w: World, id: string, t: Terms): { w: World; reply: Reply } {
  const base = negotiationOf(w, id) ? w : openTalks(w, id);
  const n = negotiationOf(base, id)!;
  const s = situation(base, id);
  const agreed = n.agreed ?? firstPromises(s);
  const reply = replyTo(base, s, agreed, t);
  if (reply.blocked) return { w: base, reply };
  const talk: Talk = { wage: t.wage, years: t.years, answer: reply.answer, reason: reply.kind === 'yes' ? 'agreed' : reply.kind === 'counter' ? 'wants more' : 'far below his ask', n: { ...n, last: t, answer: reply.kind, words: reply.words } };
  if (reply.kind === 'yes') {
    const signed = signDeal(base, s, agreed, t);
    return { w: setTalk(signed, id, { ...talk, n: { ...talk.n!, done: 'signed' } }), reply };
  }
  const patience = Math.max(0, n.patience - reply.cost);
  let next = setTalk(base, id, { ...talk, n: { ...talk.n!, patience } });
  if (patience === 0) next = walkOut(next, id, `"I've heard enough. We're not going to agree. Call me when you're serious."`);
  return { w: next, reply };
}

/** The contract he signs, with its promises (WORLD_SPEC §7.4 stage 1). */
function signDeal(w: World, s: Situation, agreed: Agreed, t: Terms): World {
  const now = w.season;
  const contract: Contract = { ...newContract(w, s.club, s.wp, t.wage, t.years) };
  if (s.budget) contract.buyout = t.release || contract.buyout;
  if (t.raise) contract.raise = t.raise;
  if (t.playoff) contract.playoff = t.playoff;
  if (t.option && !s.budget) contract.option = t.option;
  if (t.bonus) (contract.bonus = t.bonus), (contract.bonusSeason = now);
  let cur: World;
  if (agreed.start === 'next' && s.canStartNext) {
    // This season on his current deal; the new one from next season.
    const wp = w.players[s.wp.p.id];
    cur = { ...w, players: { ...w.players, [wp.p.id]: { ...wp, contract: { ...wp.contract!, next: contract }, deal: { signed: dayStamp(w) } } } };
  } else cur = sign(w, s.wp, s.me, contract);
  if (t.bonus) cur = { ...cur, clubs: cur.clubs.map((c) => (c.id === s.me ? { ...c, paid: [...(c.paid ?? []), { season: now, amount: t.bonus, player: s.wp.p.id, what: 'signing' as const }] } : c)) };
  // The promises: his agreed role (stored with the contract and judged), position, minutes.
  const id = s.wp.p.id;
  cur = withLife(cur, id, (life) => ({ ...life, role: agreed.role, events: [...life.events, { at: dayStamp(cur), text: `Signed a new contract: ${money(t.wage)} a year to ${cur.season + t.years}`, good: true, kind: 'contract' as const }].slice(-6) }));
  cur = promise(cur, id, { kind: 'role', role: agreed.role, source: 'contract' });
  cur = promise(cur, id, { kind: 'position', position: agreed.position, source: 'contract' });
  if (agreed.minutes) cur = promise(cur, id, { kind: 'minutes', minutes: agreed.minutes, source: 'contract' });
  return cur;
}

/** The minutes he could be promised: his role's band, in steps of 4. */
export function minutesChoices(lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let m = Math.max(4, lo); m <= hi; m += 4) out.push(m);
  return out;
}

/** The overall a player is judged by in talks (for sorting the squad roles). */
export const talkOverall = ovr;

// ---------------------------------------------------------------------------
// Options and bonuses at the end of a season (cap system; owner, 30 Nov 2026)

/**
 * Before the offseason, contracts with an option on next season (their last): a player option he
 * takes up only if his demand is not above his wage (otherwise he opts out and his deal ends this
 * summer); a team option is yours to decide (an inbox decision), an AI club keeps him if he is among
 * its 10 best.
 */
export function seasonOptions(w: World): World {
  const me = w.human?.club;
  const m = new Market(w);
  let cur = w;
  const inbox: InboxItem[] = [];
  for (const club of w.clubs) {
    const best = new Set(m.club(club.id).squad.slice(0, TUNING.aiKeepBest).map((x) => x.id));
    for (const id of club.roster) {
      const wp = cur.players[id];
      const c = wp.contract;
      if (!c?.option || c.years !== 2) continue;
      if (c.option === 'player') {
        const out = prospect(m, wp, club.id).demand > c.wage;
        cur = setContract(cur, id, out ? { ...c, years: 1, option: undefined } : { ...c, option: undefined });
        if (club.id === me) inbox.push({ day: Math.max(0, cur.play!.day), kind: 'news', text: out ? `${wp.p.name} uses his player option: he leaves when his contract ends this summer.` : `${wp.p.name} takes up his player option: he stays next season at ${money(c.wage)}.` });
      } else if (club.id === me) {
        inbox.push({ day: Math.max(0, cur.play!.day), kind: 'decision', text: `Team option: keep ${wp.p.name} next season at ${money(c.wage)}, or let his contract end this summer.`, decision: { kind: 'option', player: id } });
      } else cur = setContract(cur, id, best.has(id) ? { ...c, option: undefined } : { ...c, years: 1, option: undefined });
    }
  }
  return inbox.length && cur.play ? { ...cur, play: { ...cur.play, inbox: [...cur.play.inbox, ...inbox] } } : cur;
}

/** Your answer to a team option: keep him next season, or let the contract end this summer. */
export function answerOption(w: World, index: number, keep: boolean): World {
  const p = w.play!;
  const item = p.inbox[index];
  if (item?.decision?.kind !== 'option' || item.decision.done) return w;
  const id = item.decision.player;
  const c = w.players[id].contract!;
  const cur = setContract(w, id, keep ? { ...c, option: undefined } : { ...c, years: 1, option: undefined });
  return { ...cur, play: { ...cur.play!, inbox: cur.play!.inbox.map((x, i) => (i === index ? { ...x, decision: { ...item.decision!, done: keep ? 'keep' : 'drop' } } : x)) } as typeof p };
}

function setContract(w: World, id: string, c: Contract): World {
  const next = { ...c };
  if (!next.option) delete next.option;
  return { ...w, players: { ...w.players, [id]: { ...w.players[id], contract: next } } };
}

/** At the end of a season: playoff bonuses for every club that reached its league's playoffs. */
export function playoffBonuses(w: World): World {
  const p = w.play;
  if (!p) return w;
  const inPlayoffs = new Set<string>();
  for (const g of p.games) if (g.stage === 'playoff' || g.stage === 'final') (inPlayoffs.add(g.home), inPlayoffs.add(g.away));
  const clubs = w.clubs.map((club: WorldClub) => {
    if (!inPlayoffs.has(club.id)) return club;
    const add = club.roster.filter((id) => w.players[id].contract?.playoff).map((id) => ({ season: w.season, amount: w.players[id].contract!.playoff!, player: id, what: 'playoffs' as const }));
    return add.length ? { ...club, paid: [...(club.paid ?? []), ...add] } : club;
  });
  return { ...w, clubs };
}
