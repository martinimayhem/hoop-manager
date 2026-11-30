// A player's life at his club (slice L1, WORLD_SPEC §2.1): morale behind its five steps, the
// relationship with you, his agreed role, promises, and what was said to him. Plain data, saved in
// the world on the player (WorldPlayer.life); a player without it starts from his morale step.

import type { Position } from '../../engine/types';

/** FM's squad status (WORLD_SPEC §2.1). */
export type Role = 'star' | 'starter' | 'sixth' | 'rotation' | 'bench' | 'prospect';
export const ROLES: Role[] = ['star', 'starter', 'sixth', 'rotation', 'bench', 'prospect'];
export const ROLE_NAME: Record<Role, string> = {
  star: 'Star player',
  starter: 'Starter',
  sixth: 'Sixth man',
  rotation: 'Rotation',
  bench: 'Bench',
  prospect: 'Prospect',
};

export type PromiseKind = 'role' | 'minutes' | 'position' | 'start';
/** open: not judged yet; kept / risk: how the last check went; broken: for good. */
export type PromiseState = 'open' | 'kept' | 'risk' | 'broken';

export interface LifePromise {
  kind: PromiseKind;
  role?: Role;
  /** Minutes a game. */
  minutes?: number;
  position?: Position;
  /** A start: the game (its id this season) and the opponent. */
  game?: number;
  vs?: string;
  /** Day stamps (contracts.dayStamp): made, first judged, ends. */
  made: number;
  from: number;
  until: number;
  source: 'chat' | 'contract';
  state: PromiseState;
  /** Weekly checks failed in a row. */
  misses: number;
  /** How the last check went, in words ("21.4 a game", "started 2 of the last 5"). */
  note?: string;
}

/** A chat or a meeting that still counts (about three weeks). */
export interface LifeEffect {
  kind: 'chat' | 'meeting';
  value: number;
  /** Day stamp it stops counting. */
  until: number;
  /** The line on his Happiness tab. */
  text: string;
}

/** Something that happened between you (the Happiness tab's "Recent talks"). */
export interface LifeEvent {
  at: number;
  text: string;
  good: boolean | null;
  kind: 'chat' | 'meeting' | 'promise' | 'contract';
}

export interface Life {
  /** Morale, 0–100. */
  score: number;
  /** His score at the last weekly updates, oldest first. */
  trend: number[];
  /** Relationship with you, 0–100. */
  rel: number;
  /** The role agreed in his contract (otherwise it comes from his rank). */
  role?: Role;
  promises: LifePromise[];
  effects: LifeEffect[];
  events: LifeEvent[];
  /** Day stamps of promises broken since his last contract (remembered at the next one). */
  broken?: number[];
  /** Weeks running below his minutes band; weeks running at very low morale (chats he starts). */
  shortWeeks?: number;
  lowWeeks?: number;
  /** The tones of your last chats with him (the same one three times falls flat). */
  tones?: string[];
  /** Day stamp of your last chat. */
  lastChat?: number;
  /** Your last talk about his minutes: when, and his minutes a game then (he lets it rest a while, and while they rise). */
  minutesTalk?: { at: number; mins: number };
}
