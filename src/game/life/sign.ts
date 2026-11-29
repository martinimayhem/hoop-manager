// What a new contract does to a player's life (slice L1): at his own club the broken promises he
// remembered are settled (WORLD_SPEC §2.1: remembered "at his next contract"); at a new club he starts
// afresh with you, keeping his mood. Kept apart so the contract code needs nothing else from L1.

import type { WorldPlayer } from '../world/types';
import type { Life, Role } from './types';

export function signedLife(wp: WorldPlayer, clubId: string, role?: Role): WorldPlayer['life'] {
  const life = wp.life;
  if (!life) return role ? { score: 50, trend: [], rel: 50, promises: [], effects: [], events: [], role } : undefined;
  const same = wp.club === clubId && wp.status === 'club';
  const next: Life = same ? { ...life } : { score: life.score, trend: life.trend, rel: 50, promises: [], effects: [], events: [] };
  delete next.broken;
  if (role) next.role = role;
  else if (!same) delete next.role;
  return next;
}
