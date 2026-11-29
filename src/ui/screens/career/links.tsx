// Names are links (GAME_FLOW §6.1b rule 9): every player, club and competition name in the career, on
// every screen, opens its page, as in Football Manager. One component per kind, used everywhere; a
// long name ends in "…" with the full name on hover and on the linked page (rule 11).

import { createContext, useContext, type ReactNode } from 'react';
import { BIG_LEAGUE } from '../../../game/season/types';
import { cupsOf } from '../../../game/season/post';
import { clubById, competitionById } from '../../../game/world/query';
import type { World } from '../../../game/world/types';
import type { CareerView } from '../../nav';

interface LinkWorld {
  w: World;
  go: (v: CareerView) => void;
  /** The screen on show: a link to it would do nothing, so its own name is plain text there. */
  here?: CareerView;
}

export const CareerLinks = createContext<LinkWorld | null>(null);

function useLinks(): LinkWorld | null {
  return useContext(CareerLinks);
}

/**
 * How a link looks: "text" an inline name in a line or cell (the default); "name" a table's name
 * column (bold, a 44 px target, room for a badge); "card" nothing of its own (a card that is a link).
 */
export type LinkLook = 'text' | 'name' | 'card';
const LOOK: Record<LinkLook, string> = { text: 'cr-link', name: 'cr-name', card: '' };

function Link({ to, title, className, look = 'text', children }: { to: CareerView | null; title: string; className?: string; look?: LinkLook; children: ReactNode }) {
  const l = useLinks();
  const isHere = !!to && !!l?.here && to.kind === l.here.kind && ('id' in to ? to.id : null) === ('id' in l.here ? l.here.id : null);
  if (!l || !to || isHere) return <span className={`cr-link-plain ${className ?? ''}`}>{children}</span>;
  return (
    <button
      type="button"
      className={`${LOOK[look]} ${className ?? ''}`.trim()}
      title={title}
      data-link={to.kind}
      onClick={(e) => {
        // A link inside a clickable row opens its page, not the row's action.
        e.stopPropagation();
        l.go(to);
      }}
    >
      {children}
    </button>
  );
}

/** A player's name, linking to his page. */
export function PlayerLink({ id, className, look, children }: { id: string; className?: string; look?: LinkLook; children?: ReactNode }) {
  const l = useLinks();
  const wp = l?.w.players[id];
  const name = wp?.p.name ?? '?';
  return (
    <Link to={wp ? { kind: 'player', id } : null} title={name} className={className} look={look}>
      {children ?? name}
    </Link>
  );
}

/** A club's name (or its short name), linking to its page (your own club: the Club section). */
export function ClubLink({ id, short, className, look, children }: { id: string; short?: boolean; className?: string; look?: LinkLook; children?: ReactNode }) {
  const l = useLinks();
  const club = l ? clubById(l.w, id) : undefined;
  const name = club?.name ?? '?';
  return (
    <Link to={club ? { kind: 'club', id } : null} title={name} className={className} look={look}>
      {children ?? (short ? club?.abbr ?? '?' : name)}
    </Link>
  );
}

/** Where a competition id leads: a league's table, a cup's bracket; the Big League's games to its America conference. */
export function compView(w: World, id: string): CareerView | null {
  if (cupsOf(w).some((c) => c.id === id)) return { kind: 'cup', id };
  if (id === BIG_LEAGUE || id === 'big-league-final') return { kind: 'competition', id: 'big-league-america' };
  return competitionById(w, id) ? { kind: 'competition', id } : null;
}

/** A competition's name, linking to its page. */
export function CompLink({ id, name, className, look, children }: { id: string; name?: string; className?: string; look?: LinkLook; children?: ReactNode }) {
  const l = useLinks();
  const label = name ?? (l ? (competitionById(l.w, id)?.name ?? cupsOf(l.w).find((c) => c.id === id)?.name ?? id) : id);
  return (
    <Link to={l ? compView(l.w, id) : null} title={label} className={className} look={look}>
      {children ?? label}
    </Link>
  );
}

/**
 * A line of text with the names in it linked: every club and competition, and the players it names
 * (inbox and news lines are stored as text; GAME_FLOW §6.1b rule 9).
 */
export function LinkedText({ text, players = [] }: { text: string; players?: string[] }) {
  const l = useLinks();
  if (!l) return <>{text}</>;
  const w = l.w;
  type Hit = { name: string; node: (key: number) => ReactNode };
  const hits = new Map<string, Hit>();
  for (const c of w.clubs) hits.set(c.name, { name: c.name, node: (k) => <ClubLink key={k} id={c.id} /> });
  for (const c of w.competitions) hits.set(c.name, { name: c.name, node: (k) => <CompLink key={k} id={c.id} /> });
  for (const c of cupsOf(w)) hits.set(c.name, { name: c.name, node: (k) => <CompLink key={k} id={c.id} name={c.name} /> });
  for (const id of players) {
    const wp = w.players[id];
    if (wp) hits.set(wp.p.name, { name: wp.p.name, node: (k) => <PlayerLink key={k} id={id} /> });
  }
  const names = [...hits.keys()].filter((n) => text.includes(n)).sort((a, b) => b.length - a.length);
  if (!names.length) return <>{text}</>;
  const re = new RegExp(`(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g');
  const parts = text.split(re);
  return (
    <>
      {parts.map((part, i) => {
        const h = hits.get(part);
        return h ? h.node(i) : part;
      })}
    </>
  );
}
