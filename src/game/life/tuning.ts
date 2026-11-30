// Slice L1 "Players are people" (WORLD_SPEC §2.1): every number in one place, to tune. The spec's
// numbers are marked "spec"; the rest were chosen while building (listed in the slice report) and are
// for the design chat to tune.

import type { Role } from './types';

export const LIFE = {
  // ---- Personality (1–20) ------------------------------------------------------------------
  /** A trait counts as a word from these values (FM's words, up to two). */
  traitHigh: 15,
  traitLow: 5,
  modelProfessional: 18,

  // ---- Squad roles (spec: star if 4★+, then starters; under 21 with high potential = prospect) ----
  /** The best at each position start (the best of them is the star if 4★+); then by overall 6 sixth man, 7–9 rotation, the rest bench. */
  starStars: 4,
  starters: 5,
  sixthMan: 6,
  rotationTo: 9,
  /** A prospect: under this age, potential at least this far above his overall, outside the top six. */
  prospectUnder: 21,
  prospectGap: 8,
  /**
   * Expected minutes a game per role in a 48-minute game: [from, to]. Fitted to how the match engine
   * shares minutes (owner, 29 Nov 2026; the spec's were star 32+, sixth man 20–28, rotation 12–22). In
   * 40-minute (FIBA) games every band is scaled by 40/48. A prospect expects some minutes from 20.
   */
  bands: {
    star: [30, 48],
    starter: [26, 34],
    sixth: [12, 20],
    rotation: [8, 16],
    bench: [0, 12],
    prospect: [0, 48],
  } as Record<Role, [number, number]>,
  /** European clubs play FIBA's 40-minute games (their Big League home games too). */
  fibaShare: 40 / 48,  prospectMinutesFrom: 20,
  prospectMinutes: 5,

  // ---- Morale (0–100, five steps) ----------------------------------------------------------
  /** No reasons at all: this score. Steps from: low 20, okay 40, good 60, superb 80. */
  base: 50,
  steps: [20, 40, 60, 80],
  /** Each week the score moves this share of the way to its target. */
  move: 0.35,
  /** Weeks of the trend shown on the Happiness tab. */
  trendWeeks: 4,
  /** The last this many of his club's games count for minutes, results and promises (spec: 5). */
  lastGames: 5,
  /** Minutes need at least this many of his club's games this season to count. */
  minGames: 3,
  /** Minutes against his role's band (spec: up to ±20): inside it +inBand; below, × per minute short; above, + per minute over. */
  minutesMax: 20,
  inBand: 4,
  perMinuteShort: 1.25,
  perMinuteOver: 1,
  /** Results (spec: up to ±10, ambitious players double): (share won − expected) × this. */
  resultsMax: 10,
  resultsScale: 25,
  /** What a club expects (owner, 29 Nov 2026): the strongest squad in its league this share of wins, the weakest that. */
  expectTop: 0.75,
  expectBottom: 0.25,
  /** Contract (spec): underpaid (demand at least this × wage) and a refused request. */
  underpaidRatio: 1.3,
  underpaid: -10,
  refused: -10,
  /** Promises (spec): each kept +5 while it lasts; a broken one −25 for six months. */
  promiseKept: 5,
  promiseBroken: -25,
  brokenDays: 182,
  /** Talks and meetings (spec): each lasts about three weeks, up to ±15 together. */
  talkDays: 21,
  talksMax: 15,
  /** Personality (spec): temperament 15+ (a hot temper, owner 29 Nov 2026) negatives × 1.5; professionalism 15+ × 0.75; loyalty 15+ +5 at his own club. */
  hotTemper: 15,
  hotTemperFactor: 1.5,
  professional: 15,
  professionalFactor: 0.75,
  loyal: 15,
  loyalBonus: 5,

  // ---- Relationship with you (0–100, five steps) ---------------------------------------------
  relStart: 50,
  relSteps: [20, 40, 60, 80],
  /** Each week: minutes in or above his band +, below −. */
  relMinutesUp: 0.5,
  relMinutesDown: -1,
  relPromiseKept: 6,
  relPromiseBroken: -15,
  /** How much your words count in chats and meetings: from × at 0 to × at 100. */
  relWeightLow: 0.7,
  relWeightHigh: 1.3,

  // ---- Promises -------------------------------------------------------------------------------
  /** A promise made in a chat is first judged this many days later, then lasts this many days. */
  promiseGraceDays: 14,
  promiseDays: 56,
  /** Weekly checks failed in a row before a promise is broken (the first ones: at risk). */
  missesToBreak: 3,
  /** A minutes promise is met within this many minutes of it. */
  minutesSlack: 1,
  /** A starter or star role promise also needs this many starts in the last five. */
  roleStarts: 3,
  /** A broken promise is remembered at his next contract: his interest in staying (spec). */
  brokenInterest: -10,
};

/** The assistant's report (WORLD_SPEC §2.3, slice L1 part 2). */
export const REPORT = {
  /** An attribute this far above or below the average at his position (in his league) is a pro or a con; at most this many of each. */
  attrGap: 8,
  attrLines: 3,
  /** Fewer than this many lines in all: smaller differences (from attrGapMin) fill in. */
  minLines: 3,
  attrGapMin: 3,
  /** Potential this many points above his overall: still improving, even at five stars. */
  stillImproving: 3,
  /** Pros and cons shown: at most this many each (spec: 3–6 lines in all). */
  maxLines: 4,
  /** Form: his last five games' points a game this far from his season's (points, or share). */
  formPoints: 3,
  formShare: 0.25,
  /** Ages: young (room to grow) up to, in his prime from, past his best from. */
  youngTo: 22,
  primeFrom: 25,
  pastBestFrom: 32,
  /** Minutes this season before his per-36 numbers count (his, and the league average's players). */
  radarMinutes: 60,
};

/**
 * Player chats (WORLD_SPEC §2.1, slice L1 part 3): each answer's value is a morale reason that lasts
 * about three weeks (LIFE.talkDays); half of it shows at once. Values before personality and the
 * relationship (positives × 0.7–1.3 with it, negatives the other way).
 */
export const CHAT = {
  /** Shown as "Morale ++" from this, "Morale +" from small; "Little effect" between. */
  big: 7,
  small: 2.5,
  /** The share that shows at once (the rest through the weeks). */
  now: 0.5,
  /** Relationship after a chat that went well / badly. */
  relGood: 6,
  relBad: -8,
  /** The same tone this many times running: the next one falls flat (× this). */
  flatAfter: 2,
  flatFactor: 0.25,
  /** You can talk to a player once in this many days; he asks again no sooner than this. */
  everyDays: 7,
  askEveryDays: 28,
  /** He asks to talk: below his minutes band this many weeks running (and morale okay or lower); very low this many weeks: wants to leave. */
  shortWeeks: 3,
  leaveWeeks: 4,
  /**
   * After a talk about his minutes (owner, 30 Nov 2026: "it depends on the answer"): while a promise
   * about his minutes, start or role stands, the promise speaks for him (he comes back only if it
   * breaks); otherwise he lets it rest this many days, and doesn't ask while his minutes a game are
   * this much above what they were at the talk.
   */
  minutesAgainDays: 56,
  risingBy: 1.5,
  /** Form: points a minute in his last games this share above or below his season's. */
  formShare: 0.25,
  /** A minutes promise: this many more minutes than now, at least his band. */
  minutesStep: 6,
  // Answers (before personality and relationship):
  promiseBig: 9,
  promiseCalm: 6,
  dismiss: 0,
  dismissAmbitious: -6,
  firmBase: -2,
  firmPro: 6,
  firmHot: -10,
  sorry: -3,
  sorryPro: 0,
  boss: -6,
  bossPro: -2,
  stay: 3,
  stayLoyal: 6,
  praiseGood: 6,
  praiseOk: 3,
  hollow: -3,
  pushAmbitious: 5,
  help: 3,
  helpPro: 4,
  unfair: -5,
  unfairFirm: -8,
  demote: -6,
  demoteAmbitious: -10,
  encourageLow: 6,
  encourageOk: 1,
};

/** Team meetings (WORLD_SPEC §2.1, slice L1 part 3): once a week; the value each player takes (lasting about three weeks). */
export const MEETING = {
  /** The group's mood from its last five against what the club expects: confident above, struggling below, by this share. */
  moodGap: 0.15,
  /** Each tone's value in each mood. */
  confident: { positive: 6, encourage: 3, challenge: 2 },
  steady: { positive: 3, encourage: 4, challenge: 3 },
  /** The wrong tone falls flat (spec): nothing, not harm. */
  struggling: { positive: 0, encourage: 6, challenge: 4 },
  /** Players unhappy with their own minutes take a positive meeting at this share. */
  leftOut: 0.3,
  /** A challenge: professional players +, ambitious +, hot tempers this instead. */
  challengePro: 2,
  challengeAmbitious: 2,
  challengeHot: -5,
  /** Encouragement does more for the unhappy. */
  encourageLow: 2,
  /** The same tone a third meeting running falls flat (× this). */
  flatAfter: 2,
  flatFactor: 0.2,
};
