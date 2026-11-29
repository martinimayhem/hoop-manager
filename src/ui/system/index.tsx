// Design system v1 components (design/reference-v1.html; slice L1 part 0). Every L1 screen is built
// from these and system.css only. Icons are Lucide (GAME_FLOW §6.1a).

import { Angry, Check, ChevronDown, ChevronLeft, ChevronRight, CircleMinus, CirclePlus, Frown, Laugh, Meh, Minus, Plus, Smile, Star, StarHalf, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import './system.css';

// ---------------------------------------------------------------------------
// Layout

export function Panel({ title, aside, footer, fill, children, className = '', bodyClass = '' }: { title?: ReactNode; aside?: ReactNode; footer?: ReactNode; fill?: boolean; children?: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={`ds-panel ${fill ? 'fill' : ''} ${className}`}>
      {title !== undefined && (
        <div className="ds-panel-h">
          <h2>{title}</h2>
          {aside !== undefined && <span className="ds-aside">{aside}</span>}
        </div>
      )}
      <div className={`ds-panel-b ${bodyClass}`}>{children}</div>
      {footer && <div className="ds-panel-f">{footer}</div>}
    </section>
  );
}

/** A section label inside a panel ("Positives", "Recent talks"). */
export function Label({ children, tone }: { children: ReactNode; tone?: 'good' | 'bad' | 'muted' }) {
  return <div className={`ds-label ${tone ?? ''}`}>{children}</div>;
}

export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: { id: T; label: string; disabled?: boolean }[]; value: T; onChange: (t: T) => void; label: string }) {
  return (
    <div className="ds-tabs" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button key={t.id} className="ds-tab" role="tab" aria-selected={value === t.id} disabled={t.disabled} onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Button({ kind = 'secondary', wide, icon: I, children, ...rest }: { kind?: 'primary' | 'secondary' | 'text'; wide?: boolean; icon?: LucideIcon; children?: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button className={`ds-btn ds-btn-${kind} ${wide ? 'ds-btn-wide' : ''}`} {...rest}>
      {I && <I size={18} aria-hidden="true" />}
      {children}
    </button>
  );
}

export function Chip({ children }: { children: ReactNode }) {
  return <span className="ds-chip">{children}</span>;
}

// ---------------------------------------------------------------------------
// Ratings

/** The rating band (1–5) of a 1–99 value. */
export const band = (v: number) => (v >= 85 ? 5 : v >= 70 ? 4 : v >= 55 ? 3 : v >= 40 ? 2 : 1);
export const bandColour = (v: number) => `var(--ds-r${band(v)})`;

/** A rating number in its band's colour; a range shows both ends, coloured by its middle. */
export function Rating({ lo, hi = lo }: { lo: number; hi?: number }) {
  return <b className={`ds-rt b${band((lo + hi) / 2)}`}>{lo === hi ? lo : `${lo}–${hi}`}</b>;
}

/** Label, bar, number (a range: the bar covers it). */
export function AttrRow({ label, lo, hi = lo, max = 99 }: { label: ReactNode; lo: number; hi?: number; max?: number }) {
  const scale = (x: number) => (100 * x) / max;
  const tone = bandColour((99 * (lo + hi)) / 2 / max);
  return (
    <div className="ds-attr">
      <span className="ds-ellipsis">{label}</span>
      <span className="ds-bar">{lo === hi ? <i style={{ left: 0, width: `${scale(hi)}%`, background: tone }} /> : <i style={{ left: `${scale(lo)}%`, width: `${Math.max(2, scale(hi - lo))}%`, background: tone }} />}</span>
      <b className={`ds-rt b${band((99 * (lo + hi)) / 2 / max)}`}>{lo === hi ? lo : `${lo}–${hi}`}</b>
    </div>
  );
}

/** 0.5–5 stars in half stars: ability gold, potential blue. */
export function Stars({ n, kind, size = 16 }: { n: number; kind: 'ability' | 'potential'; size?: number }) {
  const fill = kind === 'ability' ? 'var(--ds-warn)' : 'var(--ds-blue)';
  return (
    <span className="ds-stars" role="img" aria-label={`${kind === 'ability' ? 'Ability' : 'Potential'}: ${n} of 5 stars`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} className="ds-star" style={{ width: size, height: size }}>
          <Star size={size} fill={i < Math.floor(n) ? fill : 'var(--ds-panel-3)'} strokeWidth={0} aria-hidden="true" />
          {i === Math.floor(n) && n % 1 !== 0 && <StarHalf size={size} fill={fill} strokeWidth={0} aria-hidden="true" />}
        </span>
      ))}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Words and lists

/** A key–value line, with an optional note under the value. */
export function Kv({ k, children, note }: { k: ReactNode; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="ds-kv">
      <span className="ds-kv-k">{k}</span>
      <b>{children}</b>
      {note !== undefined && <span className="ds-kv-note">{note}</span>}
    </div>
  );
}

/** Pros and cons, or positives and negatives: a plus or minus in a circle, then the line. */
export function ProsCons({ items, tight }: { items: { text: ReactNode; good: boolean; icon?: LucideIcon }[]; tight?: boolean }) {
  return (
    <ul className={`ds-pc ${tight ? 'tight' : ''}`}>
      {items.map((x, i) => {
        const I = x.icon ?? (x.good ? CirclePlus : CircleMinus);
        return (
          <li key={i}>
            <I size={16} className={x.icon ? '' : x.good ? 'ds-good' : 'ds-bad'} aria-label={x.icon ? undefined : x.good ? 'Positive' : 'Negative'} />
            <span>{x.text}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function StatusTile({ icon: I, k, children, tone }: { icon: LucideIcon; k: string; children: ReactNode; tone?: 'good' | 'warn' | 'bad' }) {
  return (
    <div className="ds-tile">
      <span className="k">
        <I size={16} aria-hidden="true" />
        {k}
      </span>
      <span className={`v ${tone ? `ds-${tone}` : ''}`}>{children}</span>
    </div>
  );
}

/** A promise (or what he expects): an icon for its state, the label, what, and how it stands. */
export function PromiseCard({ state, label, what, note }: { state: 'kept' | 'risk' | 'broken' | 'open'; label: ReactNode; what: ReactNode; note: ReactNode }) {
  const tone = state === 'kept' ? 'ds-good' : state === 'broken' ? 'ds-bad' : 'ds-warn';
  const I = state === 'kept' ? Check : state === 'broken' ? CircleMinus : state === 'risk' ? Frown : Meh;
  return (
    <div className="ds-prom">
      <I size={18} className={tone} aria-label={state === 'kept' ? 'Kept' : state === 'broken' ? 'Broken' : state === 'risk' ? 'At risk' : 'Not judged yet'} />
      <div>
        <span className="ds-muted">{label}</span>
        <b className={state === 'open' || state === 'kept' ? '' : tone}>{what}</b>
        <span className="ds-muted">{note}</span>
      </div>
    </div>
  );
}

/** The last few weeks as bars (0–100), with a word for the direction. */
export function TrendBars({ values, label }: { values: number[]; label: string }) {
  const last = values[values.length - 1] ?? 50;
  const first = values[0] ?? last;
  const dir = last - first > 4 ? 'rising' : first - last > 4 ? 'falling' : 'steady';
  const tone = dir === 'rising' ? 'var(--ds-good)' : dir === 'falling' ? 'var(--ds-bad)' : 'var(--ds-muted)';
  return (
    <div className="ds-trend">
      <span className="ds-muted">{label}</span>
      <span className="ds-trend-bars" role="img" aria-label={`${label}: ${dir}`}>
        {values.map((v, i) => (
          <i key={i} style={{ height: `${Math.max(8, Math.min(100, v))}%`, background: tone }} />
        ))}
      </span>
      <span style={{ color: tone }}>{dir}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Moods (GAME_FLOW §6.5: five faces that differ in mouth shape and colour)

export type MoodStep = 'very low' | 'low' | 'okay' | 'good' | 'superb';
const FACES: Record<MoodStep, { icon: LucideIcon; tone: string }> = {
  superb: { icon: Laugh, tone: 'var(--ds-r5)' },
  good: { icon: Smile, tone: 'var(--ds-good)' },
  okay: { icon: Meh, tone: 'var(--ds-muted)' },
  low: { icon: Frown, tone: 'var(--ds-warn)' },
  'very low': { icon: Angry, tone: 'var(--ds-bad)' },
};
export const moodWord = (m: MoodStep) => m[0].toUpperCase() + m.slice(1);
export const moodTone = (m: MoodStep) => FACES[m].tone;

/** A morale face, with its word when asked. */
export function Face({ m, size = 18, word }: { m: MoodStep; size?: number; word?: boolean }) {
  const { icon: I, tone } = FACES[m];
  return (
    <span className="ds-mood" style={{ color: tone }}>
      <I size={size} aria-label={word ? undefined : `Morale: ${m}`} aria-hidden={word ? true : undefined} />
      {word && moodWord(m)}
    </span>
  );
}

/** A face and a name (the meeting's squad). */
export function Person({ m, children }: { m: MoodStep; children: ReactNode }) {
  return (
    <span className="ds-person">
      <Face m={m} size={16} />
      {children}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Controls

/** − value + : for a number within limits. */
export function Stepper({ value, sub, onDown, onUp, canDown = true, canUp = true, label }: { value: ReactNode; sub?: ReactNode; onDown: () => void; onUp: () => void; canDown?: boolean; canUp?: boolean; label: string }) {
  return (
    <div className="ds-stp" role="group" aria-label={label}>
      <button className="ds-stp-b" onClick={onDown} disabled={!canDown} aria-label={`Less ${label.toLowerCase()}`}>
        <Minus size={18} aria-hidden="true" />
      </button>
      <span className="ds-stp-v">
        {value}
        {sub && <small>{sub}</small>}
      </span>
      <button className="ds-stp-b" onClick={onUp} disabled={!canUp} aria-label={`More ${label.toLowerCase()}`}>
        <Plus size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

/** The game's own dropdown (GAME_FLOW §6.1a): every option fits, nothing scrolls. Escape or a click outside closes it. */
export function Dropdown<T extends string>({ value, options, onChange, label, up }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string; up?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc, true);
    return () => {
      window.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc, true);
    };
  }, [open]);
  const current = options.find((o) => o.id === value);
  return (
    <div className="ds-dd" ref={box}>
      <button className="ds-dd-b" aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${current?.label ?? ''}`} onClick={() => setOpen(!open)}>
        {current?.label}
        <ChevronDown size={18} aria-hidden="true" />
      </button>
      {open && (
        <div className={`ds-dd-menu ${up ? 'up' : ''}`} role="listbox" aria-label={label}>
          {options.map((o) => (
            <button
              key={o.id}
              className="ds-dd-opt"
              role="option"
              aria-selected={o.id === value}
              onClick={() => {
                onChange(o.id);
                setOpen(false);
              }}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** An answer to choose: its words, then its likely effect in its tone. */
export function OptionCard({ words, effect, tone, onClick, disabled, chosen, card }: { words: ReactNode; effect?: ReactNode; tone?: 'good' | 'warn' | 'bad' | 'muted'; onClick?: () => void; disabled?: boolean; chosen?: boolean; card?: boolean }) {
  return (
    <button className={`ds-opt ${card ? 'card' : ''} ${chosen ? 'chosen' : ''}`} onClick={onClick} disabled={disabled}>
      <span>{words}</span>
      {effect && <span className={`eff ${tone ? `ds-${tone === 'muted' ? 'muted' : tone}` : ''}`}>{effect}</span>}
    </button>
  );
}

/** Someone's words. */
export function Message({ who, children, you }: { who: ReactNode; children: ReactNode; you?: boolean }) {
  return (
    <div className={`ds-msg ${you ? 'you' : ''}`}>
      <b>{who}</b>
      <p>{children}</p>
    </div>
  );
}

export function Advice({ icon: I, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="ds-advice">
      <I size={18} aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

/** The last games as pills: his points (or DNP) and won/lost; each opens that game. */
export function FormPills({ games, label }: { games: { pts: number | null; won: boolean; say: string; onOpen?: () => void }[]; label: string }) {
  return (
    <div className="ds-form" role="group" aria-label={label}>
      {games.map((g, i) => (
        <button key={i} className={`ds-pill ${g.won ? 'w' : 'l'} ${g.pts === null ? 'dnp' : ''}`} aria-label={g.say} title={g.say} onClick={g.onOpen} disabled={!g.onOpen}>
          <b>{g.pts === null ? 'DNP' : g.pts}</b>
          <small>{g.won ? 'W' : 'L'}</small>
        </button>
      ))}
    </div>
  );
}

export function Pager({ page, pages, onPage, label }: { page: number; pages: number; onPage: (p: number) => void; label: string }) {
  if (pages <= 1) return null;
  return (
    <div className="ds-pager" role="navigation" aria-label={label}>
      <button disabled={page === 0} onClick={() => onPage(page - 1)} aria-label="Previous page">
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      Page {page + 1} of {pages}
      <button disabled={page >= pages - 1} onClick={() => onPage(page + 1)} aria-label="Next page">
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Radar: one player against an average, every axis 0–1 (the caller scales).

export function Radar({ axes, mine, avg, size = 200, label, values }: { axes: string[]; mine: number[]; avg: number[]; size?: number; label: string; /** A second line under each axis name (his number · the average). */ values?: string[] }) {
  const r = size * 0.42;
  const cx = size / 2;
  const cy = size / 2;
  const angle = (i: number) => -Math.PI / 2 + (2 * Math.PI * i) / axes.length;
  const pt = (i: number, v: number) => {
    const d = r * Math.max(0, Math.min(1.15, v));
    return [cx + d * Math.cos(angle(i)), cy + d * Math.sin(angle(i))];
  };
  const poly = (vals: number[]) => vals.map((v, i) => pt(i, v).map((x) => x.toFixed(1)).join(',')).join(' ');
  // The labels sit outside the outer ring: above the top axis, below the bottom one, beside the rest.
  const lines = values ? 2 : 1;
  // Wide enough for the longest label (about 8 px a character at 14 px), less what the chart leaves free.
  const longest = Math.max(...axes.map((a) => a.length), ...(values ?? []).map((v) => v.length));
  const padX = Math.max(30, Math.round(14 + 8 * longest - 0.06 * size));
  const padY = 16 * lines + 8;
  return (
    <svg viewBox={`${-padX} ${-padY} ${size + 2 * padX} ${size + 2 * padY}`} width={size + 2 * padX} height={size + 2 * padY} role="img" aria-label={label}>
      <g fill="none">
        {[1, 2 / 3, 1 / 3].map((k) => (
          <polygon key={k} points={poly(axes.map(() => k))} stroke="var(--ds-line)" />
        ))}
        <polygon points={poly(avg)} stroke="var(--ds-muted)" strokeDasharray="3 3" />
        <polygon points={poly(mine)} fill="rgba(255,122,26,.22)" stroke="var(--ds-accent)" strokeWidth={2} />
      </g>
      {axes.map((a, i) => {
        // Outside the furthest a value is drawn (1.15).
        const [x, y] = pt(i, 1.22);
        const c = Math.cos(angle(i));
        const s = Math.sin(angle(i));
        const side = Math.abs(c) > 0.2;
        const anchor = !side ? 'middle' : c > 0 ? 'start' : 'end';
        const tx = side ? x + (c > 0 ? 6 : -6) : x;
        // First line's baseline: a block of `lines` lines above (top), below (bottom) or centred on the point.
        const first = !side ? (s < 0 ? y - 16 * (lines - 1) - 6 : y + 16) : y - 8 * (lines - 1) + 5;
        return (
          <text key={a} x={tx} y={first} textAnchor={anchor} fill="var(--ds-text-2)" fontSize={14} fontFamily="var(--ds-font)">
            {a}
            {values && (
              <tspan x={tx} dy={16} fill="var(--ds-text)" fontWeight={700}>
                {values[i]}
              </tspan>
            )}
          </text>
        );
      })}
    </svg>
  );
}