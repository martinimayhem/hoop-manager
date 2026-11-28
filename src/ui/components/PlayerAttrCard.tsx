// A player's attributes in a small card beside his row (the break screen's squad list): on hover with
// a mouse, and from his (i) button by touch or click (GAME_FLOW §6.1a: nothing hover-only). Fixed to
// the window, kept inside it: it never scrolls.

import { X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { composite } from '../../engine/ratings';
import type { Player } from '../../engine/types';
import { ATTRIBUTE_GROUPS } from '../../game/scouting';

/** Where the card goes: beside this box (a row), and whether it was opened on purpose (stays until closed). */
export interface CardAt {
  id: string;
  rect: { top: number; bottom: number; left: number; right: number };
  pinned: boolean;
}

const tone = (v: number) => (v >= 75 ? 'var(--good)' : v >= 55 ? 'var(--text)' : v >= 40 ? 'var(--warn)' : 'var(--bad)');

function Line({ label, v }: { label: string; v: number }) {
  const n = Math.round(v);
  return (
    <div className="pac-line">
      <span>{label}</span>
      <span className="pac-bar">
        <i style={{ width: `${Math.max(2, Math.min(100, n))}%`, background: tone(n) }} />
      </span>
      <b style={{ color: tone(n) }}>{n}</b>
    </div>
  );
}

export function PlayerAttrCard({ player, at, onClose }: { player: Player; at: CardAt; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  // Beside the row: to the right of its name when there is room, else to its left; kept in the window.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const gap = 8;
    let left = at.rect.left + Math.min(260, (at.rect.right - at.rect.left) * 0.4);
    if (left + w > innerWidth - gap) left = Math.max(gap, innerWidth - gap - w);
    let top = at.rect.bottom + 4;
    if (top + h > innerHeight - gap) top = Math.max(gap, at.rect.top - h - 4);
    setPos({ top, left });
  }, [at]);
  // Opened on purpose: Escape or a tap elsewhere closes it (only it).
  useEffect(() => {
    if (!at.pinned) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    const down = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) onClose();
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', down, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', down, true);
    };
  }, [at.pinned, onClose]);

  const c = composite(player);
  return (
    <div
      ref={box}
      className="pac"
      role={at.pinned ? 'dialog' : 'tooltip'}
      aria-label={`${player.name}: attributes`}
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
    >
      <div className="pac-head">
        <b>{player.name}</b>
        <span className="muted">
          {player.position} · {player.heightCm} cm · {player.archetype}
        </span>
        {at.pinned && (
          <button className="pac-close" onClick={onClose} aria-label="Close" title="Close">
            <X size={18} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="pac-cols">
        {ATTRIBUTE_GROUPS.map((g) => (
          <div key={g.key} className="pac-group">
            <span className="pac-label lbl">{g.label}</span>
            {g.attrs.map((a) => (
              <Line key={a.key} label={a.label} v={player.attrs[a.key]} />
            ))}
          </div>
        ))}
        <div className="pac-group">
          <span className="pac-label lbl">On the court</span>
          <Line label="Perimeter defence" v={c.perimeterD} />
          <Line label="Rim protection" v={c.rimProtection} />
          <Line label="Inside scoring" v={c.insideScoring} />
        </div>
      </div>
    </div>
  );
}
