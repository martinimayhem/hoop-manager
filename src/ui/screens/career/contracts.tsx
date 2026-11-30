import { boxName } from '../../components/BoxScoreTable';
// The contract screen and the free agents (WORLD_SPEC §7.0–§7.1, GAME_FLOW §6.4 "Player lists outside
// your club"), laid out as Football Manager 2024's Contract Negotiation and Player Search: a strip
// with what limits you, a view menu (Overview, Stats, Attributes), a sortable, paged table, and a side
// panel for the selected player (the offer, his profile, a comparison with your best player at his
// position). Nothing scrolls: the table pages. The top bar's Continue is the screen's next step
// (GAME_FLOW §6.1b rule 10), so there is no Continue on the page itself.

import { Minus, Plus, UserRound } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ageAt,
  answerTo,
  canPay,
  expiring,
  INTEREST_LABEL,
  Market,
  minimumDeal,
  offseasonOf,
  prospect,
  roomAfter,
  shortOf,
  SQUAD,
  talksClosed,
  talksOf,
  TUNING,
  underContract,
  type Interest,
  type Prospect,
  type Talk,
} from '../../../game/season/contracts';
import { comparePartner, DEFAULT_FILTER, filterRows, knowledge, lastLine, seasons, strengths, type MarketFilter, type MarketRow, type PerGame } from '../../../game/season/market';
import { ATTRIBUTE_GROUPS, type AttrKey, type Range } from '../../../game/scouting';
import { MAX_CONTRACT, money, tidy } from '../../../game/world/money';
import { clubById, leagueOf } from '../../../game/world/query';
import type { World, WorldClub, WorldPlayer } from '../../../game/world/types';
import { NextIcon } from '../../icons';
import { useSort } from '../../components/sortable';
import { useMedia } from '../../components/useMedia';
import { ClubLink, CompLink, PlayerLink } from './links';
import { attrRange, CareerPortrait, code3, mid, MoraleFace, overallRange, Pager, playerStars, ratingTone, showRange, Stars, useFitRows } from './parts';
import type { Nav } from './screens';

export interface DealActions {
  onOffer: (id: string, wage: number, years: number) => Talk | null;
  onLetGo: (id: string, go: boolean) => void;
  /** Contract screen done: on to the free agents (the top bar's Continue). */
  onContractsDone: () => void;
  onAutoFill: () => void;
  /** Release one of your players (his wages keep counting: WORLD_SPEC §7.0). */
  onRelease: (id: string) => void;
  /** Your answer to a "wants a new contract" message. */
  onDecision: (index: number, answer: 'talk' | 'refuse') => void;
  /** Free-agent screen done: the AI clubs sign, then the season can start (the top bar's Continue). */
  onFreeDone: () => void;
}

const TONE: Record<Interest, string> = { wont: 'bad', reluctant: 'warn', interested: 'ok', keen: 'good' };

export function InterestTag({ i }: { i: Prospect['interest'] }) {
  return <span className={`cr-interest ${TONE[i.band]}`}>{INTEREST_LABEL[i.band]}</span>;
}

/** A range as its two ends, coloured by its middle (GAME_FLOW §6.4). */
function RangeCell({ r }: { r: Range }) {
  return (
    <span className="mk-range" style={{ color: ratingTone(mid(r)) }}>
      {showRange(r)}
    </span>
  );
}

const one = (x: number | null | undefined, d = 1) => (x === null || x === undefined ? '—' : x.toFixed(d));
const pctOf = (x: number | null) => (x === null ? '—' : `${Math.round(x)}`);

type ViewKind = 'overview' | 'stats' | 'attributes';
const VIEWS: [ViewKind, string][] = [
  ['overview', 'Overview'],
  ['stats', 'Stats'],
  ['attributes', 'Attributes'],
];
const VIEW_KEY = 'hm.market.view';
function useView(): [ViewKind, (v: ViewKind) => void] {
  const [v, setV] = useState<ViewKind>(() => {
    try {
      const s = localStorage.getItem(VIEW_KEY);
      return s === 'stats' || s === 'attributes' ? s : 'overview';
    } catch {
      return 'overview';
    }
  });
  return [
    v,
    (x) => {
      setV(x);
      try {
        localStorage.setItem(VIEW_KEY, x);
      } catch {
        /* this visit only */
      }
    },
  ];
}

/** Where the deal leaves you, this season and next (cap room or budget room). */
function RoomLine({ w, me, wp, wage, years }: { w: World; me: WorldClub; wp: WorldPlayer | null; wage: number; years: number }) {
  const r = roomAfter(w, me, wp, wage, years);
  const v = (x: number) => (x < 0 ? `−${money(-x)}` : money(x));
  return (
    <span className="mk-leaves">
      <span className="cr-label">Leaves</span> <b className={r.now < 0 ? 'warn' : ''}>{v(r.now)}</b> this season · <b className={r.next < 0 ? 'warn' : ''}>{v(r.next)}</b> next
    </span>
  );
}

// ---------------------------------------------------------------------------
// The negotiation panel

type PanelTab = 'offer' | 'profile' | 'compare';

function SeasonRow({ s, w }: { s: PerGame | null; w: World }) {
  if (!s) return <span className="cr-sub">No games last season.</span>;
  return (
    <div className="mk-season-box">
      <span className="cr-label">{s.season === w.season ? 'This season' : `${s.season}–${String(s.season + 1).slice(2)}`}, per game</span>
    <table className="cr-table cr-mini mk-season">
      <thead>
        <tr>
          <th title="Games">GP</th>
          <th title="Minutes a game">MIN</th>
          <th title="Points a game">PTS</th>
          <th title="Rebounds a game">REB</th>
          <th title="Assists a game">AST</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>{s.gp}</td>
          <td>{one(s.min)}</td>
          <td>{one(s.pts)}</td>
          <td>{one(s.reb)}</td>
          <td>{one(s.ast)}</td>
        </tr>
      </tbody>
    </table>
    </div>
  );
}

function Stepper({ value, onDown, onUp, downOff, upOff, label, unit, extra }: { value: ReactNode; onDown: () => void; onUp: () => void; downOff: boolean; upOff: boolean; label: string; unit: string; extra?: ReactNode }) {
  return (
    <div className="mk-field">
      <span className="mk-field-label">
        <span className="cr-label">{label}</span>
        {extra}
      </span>
      <div className="cr-stepper">
        <button className="cr-back icon" disabled={downOff} onClick={onDown} aria-label={`Less ${unit}`} title={`Less ${unit}`}>
          <Minus size={18} aria-hidden="true" />
        </button>
        <b>{value}</b>
        <button className="cr-back icon" disabled={upOff} onClick={onUp} aria-label={`More ${unit}`} title={`More ${unit}`}>
          <Plus size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function Panel({ w, wp, me, mode, talk, gone, actions, nav }: { w: World; wp: WorldPlayer; me: WorldClub; mode: 'contracts' | 'free'; talk?: Talk; gone?: boolean; actions: DealActions; nav: Nav }) {
  const m = useMemo(() => new Market(w), [w]);
  const p = prospect(m, wp, me.id);
  const [tab, setTab] = useState<PanelTab>('offer');
  const [lo, hi] = TUNING.years[me.moneySystem];
  const floor = minimumDeal(me);
  const own = wp.status === 'club' && wp.club === me.id;
  const now = own && wp.contract?.wage ? wp.contract.wage : 0;
  const start = Math.max(p.demand, underContract(wp, me.id) ? now : 0);
  const [wage, setWage] = useState(start);
  const [years, setYears] = useState(Math.min(hi, Math.max(lo, ageAt(w, wp) <= 26 ? 3 : ageAt(w, wp) <= 30 ? 2 : 1)));
  const step = Math.max(10_000, tidy(p.demand * 0.05));
  const stars = playerStars(w, wp);
  const signed = own && (wp.contract?.years ?? 0) > 0 && talk?.answer === 'yes';
  const full = !own && me.roster.length >= SQUAD;
  const wont = p.interest.band === 'wont';
  const closed = own ? talksClosed(w, wp, me.id) : null;
  const affordable = canPay(w, me, wp, wage);
  const below = underContract(wp, me.id) && wage < now;
  const will = answerTo(wage, p.demand);
  const blocked = wont || full || !!closed;
  const predict = closed
    ? { text: `He won't talk: ${closed}.`, tone: 'bad' }
    : wont
      ? { text: `Won't consider your club: ${p.interest.reason}. No offer is possible.`, tone: 'bad' }
      : full
        ? { text: `Your squad is full (${SQUAD}).`, tone: 'bad' }
        : !affordable
          ? { text: me.moneySystem === 'cap' ? (own ? 'Over the hard ceiling: your club can’t pay this.' : 'No cap room for this: only a minimum contract fits.') : 'Over your wage budget: only a minimum deal fits.', tone: 'bad' }
          : below
            ? { text: 'He will say no: won’t take less than he earns now.', tone: 'bad' }
            : will === 'yes'
              ? { text: 'He will say yes.', tone: 'good' }
              : will === 'ask'
                ? { text: `He will ask for his demand (${money(p.demand)}).`, tone: 'warn' }
                : { text: `He will say no: ${p.interest.band === 'reluctant' ? p.interest.reason : 'wants more money'}.`, tone: 'bad' };
  const change = now ? Math.round(((p.demand - now) / now) * 100) : null;
  const send = (x = wage) => {
    const t = actions.onOffer(wp.p.id, x, years);
    if (t?.answer === 'ask') setWage(p.demand);
  };
  const partner = comparePartner(w, wp);
  const lastClub = wp.club ?? [...(wp.career ?? [])].reverse().find((c) => c.club)?.club;
  return (
    <section className="cr-card mk-panel" aria-label={`${wp.p.name}: contract`}>
      <div className="mk-head">
        <CareerPortrait w={w} wp={wp} size={52} />
        <div className="mk-head-id">
          <b className="mk-name">
            <PlayerLink id={wp.p.id} />
          </b>
          <span className="cr-sub">
            {wp.p.position} · {ageAt(w, wp)} yrs · {code3(wp.nationality)}
            {!own && lastClub ? (
              <>
                {' · '}
                <ClubLink id={lastClub} />
              </>
            ) : null}
          </span>
          <span className="mk-stars">
            <Stars n={stars.ability} kind="ability" size={13} />
            <Stars n={stars.potential} kind="potential" size={13} />
            <MoraleFace m={wp.morale} size={18} />
          </span>
        </div>
      </div>
      <div className="mk-tabs-row">
      <div className="cr-tabs mk-tabs" role="tablist" aria-label="Panel">
        {(
          [
            ['offer', own ? 'Contract' : 'Offer'],
            ['profile', 'Details'],
            ['compare', 'Compare'],
          ] as [PanelTab, string][]
        ).map(([id, l]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {l}
          </button>
        ))}
      </div>
        <button className="cr-chip link mk-profile" onClick={() => nav.go({ kind: 'player', id: wp.p.id })} aria-label="Open profile" title={`Open ${wp.p.name}'s page`}>
          <UserRound size={16} aria-hidden="true" /> Profile
        </button>
      </div>
      {tab === 'offer' && (
        <div className="mk-body mk-offer-body">
          <div className="mk-col">
          <SeasonRow s={lastLine(w, wp)} w={w} />
          <div className="mk-why">
            <span className="cr-label">Why</span>
            <span>
              <InterestTag i={p.interest} /> <span className="cr-sub">{own ? 'about staying' : 'about your club'}</span>
            </span>
            <ul>
              {p.interest.factors.map((f) => (
                <li key={f.text} className={f.good ? 'good' : 'bad'}>
                  {f.good ? '+' : '−'} {f.text}
                </li>
              ))}
            </ul>
          </div>
          <div className="mk-money">
            <span>
              <span className="cr-label">Demand</span> <b>{money(p.demand)}</b>
            </span>
            {now > 0 && (
              <span>
                <span className="cr-label">Wage now</span> <b>{money(now)}</b>
              </span>
            )}
            {change !== null && !signed && (
              <span className={change > 0 ? 'warn' : change < 0 ? 'good' : ''}>{change === 0 ? '±0%' : `${change > 0 ? '+' : '−'}${Math.abs(change)}%`}</span>
            )}
          </div>
          </div>
          <div className="mk-col">
          {signed ? (
            <p className="cr-offer-note good">
              Agreed: {money(wp.contract!.wage)} to {w.season + wp.contract!.years}.
            </p>
          ) : (
            <>
              <div className="mk-offer">
                <Stepper
                  label="Wage"
                  extra={
                    !blocked && wage !== p.demand ? (
                      <button className="cr-link mk-demand-link" onClick={() => setWage(p.demand)} title={`Set the offer to his demand (${money(p.demand)})`}>
                        His demand
                      </button>
                    ) : null
                  }
                  unit="wage"
                  value={money(wage)}
                  downOff={blocked || wage <= floor}
                  upOff={blocked || wage >= MAX_CONTRACT}
                  onDown={() => setWage(Math.max(floor, wage - step))}
                  onUp={() => setWage(Math.min(MAX_CONTRACT, wage + step))}
                />
                <Stepper
                  label={`Years · to ${w.season + years}`}
                  unit="years"
                  value={years}
                  downOff={blocked || years <= lo}
                  upOff={blocked || years >= hi}
                  onDown={() => setYears(years - 1)}
                  onUp={() => setYears(years + 1)}
                />
              </div>
              {/* One answer line: his reply to the offer you sent, until you change it; before that, what he will say. */}
              {talk && talk.wage === wage && talk.years === years ? (
                <p className={`cr-offer-note ${talk.answer === 'yes' ? 'good' : talk.answer === 'ask' ? 'warn' : 'bad'}`}>
                  He said {talk.answer === 'yes' ? 'yes' : talk.answer === 'ask' ? `he wants ${money(p.demand)}` : 'no'}: {talk.reason}.
                </p>
              ) : (
                <p className={`cr-offer-note ${predict.tone}`}>{predict.text}</p>
              )}
              <RoomLine w={w} me={me} wp={wp} wage={blocked ? 0 : wage} years={years} />
              <div className="cr-offer-actions">
                {own && mode === 'contracts' && (wp.contract?.years ?? 0) <= 0 &&
                  (gone ? (
                    <button className="cr-chip link" onClick={() => actions.onLetGo(wp.p.id, false)}>
                      Undo: keep talking
                    </button>
                  ) : (
                    <button className="cr-chip link" onClick={() => actions.onLetGo(wp.p.id, true)}>
                      Let him go
                    </button>
                  ))}
                {talk?.answer === 'ask' && wage !== p.demand ? (
                  <button className="primary mk-offer-btn" onClick={() => send(p.demand)}>
                    Agree to {money(p.demand)} <NextIcon />
                  </button>
                ) : (
                  <button className="primary mk-offer-btn" disabled={blocked || !affordable || gone} onClick={() => send()} title={blocked || !affordable ? predict.text : undefined}>
                    Offer <NextIcon />
                  </button>
                )}
              </div>
            </>
          )}
          </div>
        </div>
      )}
      {tab === 'profile' && <Profile w={w} wp={wp} />}
      {tab === 'compare' && (partner ? <Compare w={w} a={wp} b={partner} demand={p.demand} /> : <span className="cr-sub">No one to compare with.</span>)}
    </section>
  );
}

/** Attribute groups with their ranges, his last three seasons, his strengths and weaknesses. */
function Profile({ w, wp }: { w: World; wp: WorldPlayer }) {
  const values = Object.fromEntries(ATTRIBUTE_GROUPS.flatMap((g) => g.attrs.map((a) => [a.key, mid(attrRange(w, wp, a.key))]))) as Record<AttrKey, number>;
  const s = strengths(values);
  const ss = seasons(w, wp, 3);
  return (
    <div className="mk-body mk-details-body">
      <div className="mk-attrs">
        {ATTRIBUTE_GROUPS.map((g) => (
          <div key={g.key} className="mk-attr-group">
            <span className="cr-label">{g.label}</span>
            {g.attrs.map((a) => (
              <span key={a.key} className="mk-attr">
                <span>{a.label}</span>
                <RangeCell r={attrRange(w, wp, a.key)} />
              </span>
            ))}
          </div>
        ))}
      </div>
      <div className="mk-sw">
        <span className="good">+ {s.good.join(', ')}</span>
        <span className="bad">− {s.bad.join(', ')}</span>
      </div>
      <table className="cr-table cr-mini mk-season">
        <thead>
          <tr>
            <th className="left">Season</th>
            <th className="left">Club</th>
            <th title="Games">GP</th>
            <th title="Points a game">PTS</th>
            <th title="Rebounds a game">REB</th>
            <th title="Assists a game">AST</th>
            <th title="Three-point %">3P%</th>
          </tr>
        </thead>
        <tbody>
          {ss.length ? (
            ss.map((x) => (
              <tr key={`${x.season}-${x.club}`}>
                <td className="left">{`${String(x.season).slice(2)}–${String(x.season + 1).slice(2)}`}</td>
                <td className="left">{x.club ? <ClubLink id={x.club} short /> : '—'}</td>
                <td>{x.gp}</td>
                <td>{one(x.pts)}</td>
                <td>{one(x.reb)}</td>
                <td>{one(x.ast)}</td>
                <td>{pctOf(x.tp)}</td>
              </tr>
            ))
          ) : (
            <tr>
              <td className="left muted" colSpan={7}>
                No seasons played yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** Him next to your best player at his position: ranges, stats and wage side by side (GAME_FLOW §6.4). */
function Compare({ w, a, b, demand }: { w: World; a: WorldPlayer; b: WorldPlayer; demand: number }) {
  const la = lastLine(w, a);
  const lb = lastLine(w, b);
  const row = (label: string, x: ReactNode, y: ReactNode) => (
    <tr key={label}>
      <td className="left muted">{label}</td>
      <td>{x}</td>
      <td>{y}</td>
    </tr>
  );
  const groupMid = (wp: WorldPlayer, keys: AttrKey[]) => {
    const rs = keys.map((k) => attrRange(w, wp, k));
    return { lo: Math.round(rs.reduce((s, r) => s + r.lo, 0) / rs.length), hi: Math.round(rs.reduce((s, r) => s + r.hi, 0) / rs.length) };
  };
  const head = (
    <thead>
      <tr>
        <th className="left" />
        <th>
          <PlayerLink id={a.p.id}>{boxName(a.p.name)}</PlayerLink>
        </th>
        <th>
          <PlayerLink id={b.p.id}>{boxName(b.p.name)}</PlayerLink>
        </th>
      </tr>
    </thead>
  );
  const cols = (
    <colgroup>
      <col style={{ width: '36%' }} />
      <col style={{ width: '32%' }} />
      <col style={{ width: '32%' }} />
    </colgroup>
  );
  // Two tables: ratings, then numbers (side by side on a narrow screen, so the list keeps its rows).
  return (
    <div className="mk-body mk-compare-body">
      <table className="cr-table cr-mini mk-compare">
        {cols}
        {head}
        <tbody>
          {row('Overall', <RangeCell r={overallRange(w, a)} />, <RangeCell r={overallRange(w, b)} />)}
          {ATTRIBUTE_GROUPS.map((g) => row(g.short, <RangeCell r={groupMid(a, g.attrs.map((x) => x.key))} />, <RangeCell r={groupMid(b, g.attrs.map((x) => x.key))} />))}
          {row('3-point', <RangeCell r={attrRange(w, a, 'three')} />, <RangeCell r={attrRange(w, b, 'three')} />)}
        </tbody>
      </table>
      <table className="cr-table cr-mini mk-compare">
        {cols}
        {head}
        <tbody>
          {row('Pos · age', `${a.p.position} · ${ageAt(w, a)}`, `${b.p.position} · ${ageAt(w, b)}`)}
          {row('PTS a game', one(la?.pts), one(lb?.pts))}
          {row('REB · AST', `${one(la?.reb)} · ${one(la?.ast)}`, `${one(lb?.reb)} · ${one(lb?.ast)}`)}
          {row('MIN · 3P%', `${one(la?.min)} · ${pctOf(la?.tp ?? null)}`, `${one(lb?.min)} · ${pctOf(lb?.tp ?? null)}`)}
          {row('Wage', a.status === 'free' ? `asks ${money(demand)}` : money(a.contract?.wage ?? 0), money(b.contract?.wage ?? 0))}
        </tbody>
      </table>
    </div>
  );
}
// ---------------------------------------------------------------------------
// The list

function statusOf(w: World, wp: WorldPlayer, me: string, talk: Talk | undefined, gone: boolean): { text: string; tone: string } {
  if (gone) return { text: 'Leaving', tone: 'muted' };
  if (talk?.answer === 'yes' && wp.contract) return { text: `Agreed ${money(wp.contract.wage)} to ${w.season + wp.contract.years}`, tone: 'good' };
  if (wp.club === me && (wp.contract?.years ?? 0) > 0 && !talk) return { text: `Under contract to ${w.season + wp.contract!.years}`, tone: 'muted' };
  if (!talk) return { text: 'No offer yet', tone: 'muted' };
  // (Status texts stay short: the column is narrow.)
  if (talk.answer === 'ask') return { text: 'Asks for more', tone: 'warn' };
  return { text: 'Said no', tone: 'bad' };
}

const POSITIONS: MarketFilter['pos'][] = ['All', 'PG', 'SG', 'SF', 'PF', 'C'];
const AGES: [MarketFilter['age'], string][] = [
  ['any', 'Any age'],
  ['u25', 'Under 25'],
  ['25-30', '25–30'],
  ['o30', 'Over 30'],
];

function MarketScreen({ w, nav, actions, mode, focus }: { w: World; nav: Nav; actions: DealActions; mode: 'contracts' | 'free'; focus?: string }) {
  const me = clubById(w, w.human!.club)!;
  const off = offseasonOf(w);
  const talks = talksOf(w);
  const m = useMemo(() => new Market(w), [w]);
  const narrow = useMedia('(max-width: 1100px)');
  const [view, setView] = useView();
  const [group, setGroup] = useState(ATTRIBUTE_GROUPS[1].key);
  const [filter, setFilter] = useState<MarketFilter>(mode === 'free' ? DEFAULT_FILTER : { ...DEFAULT_FILTER, affordable: false, showWont: true });
  // The contract screen: your expiring players (they stay listed after a deal), or your whole squad for talks at any time.
  const [contractIds] = useState(() => (off?.step === 'contracts' ? expiring(w, me.id) : me.roster.map((id) => w.players[id])).map((wp) => wp.p.id));
  const all: MarketRow[] = useMemo(() => {
    const list = mode === 'free' ? w.freeAgents.map((id) => w.players[id]) : contractIds.map((id) => w.players[id]).filter((wp) => wp.club === me.id || off?.letGo.includes(wp.p.id));
    return list.map((wp) => ({ wp, p: prospect(m, wp, me.id) }));
  }, [w, m, mode, contractIds, me.id, off]);
  const { rows: filtered, wont } = useMemo(() => filterRows(w, all, filter), [w, all, filter]);
  const sorter = useSort<MarketRow>((r, key) => {
    const l = lastLine(w, r.wp);
    switch (key) {
      case 'name':
        return r.wp.p.name;
      case 'pos':
        return -['PG', 'SG', 'SF', 'PF', 'C'].indexOf(r.wp.p.position);
      case 'age':
        return ageAt(w, r.wp);
      case 'ab':
        return mid(overallRange(w, r.wp));
      case 'pot':
        return playerStars(w, r.wp).potential;
      case 'demand':
        return r.p.interest.band === 'wont' ? null : r.p.demand;
      case 'wage':
        return r.wp.contract?.wage ?? null;
      case 'int':
        return ['wont', 'reluctant', 'interested', 'keen'].indexOf(r.p.interest.band);
      case 'know':
        return ['Little', 'Some', 'Good'].indexOf(knowledge(w, r.wp));
      case 'club': {
        const c = r.wp.club ?? [...(r.wp.career ?? [])].reverse().find((x) => x.club)?.club;
        return c ? (clubById(w, c)?.name ?? null) : null;
      }
      case 'status':
        return statusOf(w, r.wp, me.id, talks[r.wp.p.id], !!off?.letGo.includes(r.wp.p.id)).text;
      case 'gp':
        return l?.gp ?? null;
      case 'min':
        return l?.min ?? null;
      case 'pts':
        return l?.pts ?? null;
      case 'reb':
        return l?.reb ?? null;
      case 'ast':
        return l?.ast ?? null;
      case 'stl':
        return l?.stl ?? null;
      case 'blk':
        return l?.blk ?? null;
      case 'fg':
        return l?.fg ?? null;
      case 'tp':
        return l?.tp ?? null;
      case 'ft':
        return l?.ft ?? null;
      default:
        if (key.startsWith('a:')) return mid(attrRange(w, r.wp, key.slice(2) as AttrKey));
        return null;
    }
  });
  const sorted = sorter.sorted(filtered);
  const box = useRef<HTMLDivElement>(null);
  const fit = useFitRows(sorted.length, '.mk-table tbody tr', `${view}|${group}|${JSON.stringify(filter)}|${sorted.length}`, box, 1);
  const [sel, setSel] = useState<string | null>(focus ?? null);
  // A free agent who signs leaves the list: the strip says so (FM's "signed" confirmation).
  const [signedNote, setSignedNote] = useState<string | null>(null);
  const acts: DealActions = {
    ...actions,
    onOffer: (id, wage, years) => {
      const t = actions.onOffer(id, wage, years);
      if (t?.answer === 'yes' && mode === 'free') {
        setSignedNote(`Signed ${w.players[id].p.name}: ${money(wage)} a year to ${w.season + t.years}`);
        setSel(null);
      }
      return t;
    },
  };
  // Opened for one player (talks at any time): show his page of the list.
  useEffect(() => {
    if (!focus) return;
    const i = sorted.findIndex((r) => r.wp.p.id === focus);
    if (i >= 0 && (i < fit.from || i >= fit.to) && fit.size > 0) fit.setPage(Math.floor(i / fit.size));
    // Once the page size is known.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fit.size]);
  const page = sorted.slice(fit.from, fit.to);
  const chosen = (sel && sorted.find((r) => r.wp.p.id === sel)?.wp) || page[0]?.wp;
  const short = shortOf(w, me.id);
  const room = roomAfter(w, me, null, 0, 0);
  const agreed = contractIds.filter((id) => talks[id]?.answer === 'yes').length;
  const leaving = off?.letGo.length ?? 0;
  const grp = ATTRIBUTE_GROUPS.find((g) => g.key === group)!;
  const stat = (key: string, label: string, tip: string) => sorter.th(key, label, { tip });

  return (
    <div className="cr-page cr-page-fill cr-deals mk">
      <div className="mk-strip">
        <h1>{mode === 'free' ? 'Free agents' : 'Contracts'}</h1>
        <span className={`mk-room ${room.now < 0 ? 'warn' : ''}`}>
          <span className="cr-label">{room.label} this season</span>
          <b>{room.now < 0 ? `−${money(-room.now)}` : money(room.now)}</b>
        </span>
        <span className={`mk-room ${room.next < 0 ? 'warn' : ''}`}>
          <span className="cr-label">{room.label} next season</span>
          <b>{room.next < 0 ? `−${money(-room.next)}` : money(room.next)}</b>
        </span>
        <span className={`mk-room ${mode === 'free' && short ? 'warn' : ''}`}>
          <span className="cr-label">Squad</span>
          <b>
            {me.roster.length} of {SQUAD}
          </b>
        </span>
        <span className="mk-room mk-state">
          <span className="cr-label">{mode === 'free' ? 'Free agency' : 'Contracts'}</span>
          <span>
            {mode === 'free'
              ? `You sign first · ${w.freeAgents.length} free agents`
              : off?.step === 'contracts'
                ? `${contractIds.length} run out · ${agreed} agreed · ${leaving} leaving`
                : 'Talks with your players'}
          </span>
          {signedNote && <span className="good">{signedNote}</span>}
        </span>
        {mode === 'free' && short > 0 && (
          <button className="cr-chip link" onClick={actions.onAutoFill} title="Sign the best free agents you can afford until you have 13">
            Auto-fill
          </button>
        )}
      </div>
      <div className="cr-deals-body">
        <section className="cr-card cr-deals-list">
          <div className="mk-controls">
            <div className="cr-tabs" role="tablist" aria-label="View">
              {VIEWS.map(([id, l]) => (
                <button key={id} role="tab" aria-selected={view === id} className={view === id ? 'on' : ''} onClick={() => setView(id)}>
                  {l}
                </button>
              ))}
            </div>
            {view === 'attributes' && (
              <select className="mk-select" value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Attribute group">
                {ATTRIBUTE_GROUPS.map((g) => (
                  <option key={g.key} value={g.key}>
                    {g.label}
                  </option>
                ))}
              </select>
            )}
            {mode === 'free' && (
              <>
                <select className="mk-select" value={filter.pos} onChange={(e) => setFilter({ ...filter, pos: e.target.value as MarketFilter['pos'] })} aria-label="Position">
                  {POSITIONS.map((x) => (
                    <option key={x} value={x}>
                      {x === 'All' ? 'All positions' : x}
                    </option>
                  ))}
                </select>
                <select className="mk-select" value={filter.age} onChange={(e) => setFilter({ ...filter, age: e.target.value as MarketFilter['age'] })} aria-label="Age">
                  {AGES.map(([x, l]) => (
                    <option key={x} value={x}>
                      {l}
                    </option>
                  ))}
                </select>
                <button className={`cr-toggle ${filter.affordable ? 'on' : ''}`} aria-pressed={filter.affordable} onClick={() => setFilter({ ...filter, affordable: !filter.affordable })}>
                  Affordable
                </button>
                <button className={`cr-toggle ${filter.showWont ? 'on' : ''}`} aria-pressed={filter.showWont} onClick={() => setFilter({ ...filter, showWont: !filter.showWont })} title="Players who won't consider your club">
                  Won't consider ({wont})
                </button>
              </>
            )}
            {sorter.sortButton}
          </div>
          <div className="cr-deals-box" ref={box}>
            <table className={`cr-table mk-table view-${view}`}>
              <thead>
                <tr>
                  {view === 'overview' && (
                    <>
                      {sorter.th('name', 'Player', { left: true })}
                      {mode === 'free' && sorter.th('club', 'Last club', { left: true })}
                      {sorter.th('pos', 'Pos', { tip: 'Position' })}
                      {sorter.th('age', 'Age')}
                      {sorter.th('ab', 'Ability', { tip: 'Ability stars (your staff’s estimate)' })}
                      {sorter.th('pot', 'Pot.', { tip: 'Potential stars (your staff’s estimate)' })}
                      {mode === 'contracts' && sorter.th('min', 'Min', { tip: 'Minutes a game last season' })}
                      {mode === 'contracts' && sorter.th('wage', 'Wage', { tip: 'Yearly wage now' })}
                      {sorter.th('demand', 'Demand', { tip: 'His yearly wage demand at your club' })}
                      {sorter.th('int', 'Interest', { tip: mode === 'free' ? 'Interest in your club' : 'Interest in staying', left: true })}
                      {mode === 'free' ? sorter.th('know', 'Know.', { tip: 'How well you know him: Good (your league, ±2), Some (your region, ±4), Little (±6)', left: true }) : sorter.th('status', 'Status', { left: true })}
                    </>
                  )}
                  {view === 'stats' && (
                    <>
                      {sorter.th('pos', 'Pos', { tip: 'Position' })}
                      {sorter.th('name', 'Player', { left: true })}
                      {sorter.th('age', 'Age')}
                      {stat('gp', 'GP', 'Games last season')}
                      {stat('min', 'MIN', 'Minutes a game')}
                      {stat('pts', 'PTS', 'Points a game')}
                      {stat('reb', 'REB', 'Rebounds a game')}
                      {stat('ast', 'AST', 'Assists a game')}
                      {stat('stl', 'STL', 'Steals a game')}
                      {stat('blk', 'BLK', 'Blocks a game')}
                      {stat('fg', 'FG%', 'Field-goal %')}
                      {stat('tp', '3P%', 'Three-point %')}
                      {stat('ft', 'FT%', 'Free-throw %')}
                    </>
                  )}
                  {view === 'attributes' && (
                    <>
                      {sorter.th('pos', 'Pos', { tip: 'Position' })}
                      {sorter.th('name', 'Player', { left: true })}
                      {sorter.th('ab', 'OVR', { tip: 'Overall (a range: your knowledge of him)' })}
                      {grp.attrs.map((a) => sorter.th(`a:${a.key}`, a.label, { tip: a.label }))}
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {page.map((r) => {
                  const { wp, p } = r;
                  const l = lastLine(w, wp);
                  const st = playerStars(w, wp);
                  const lastClub = wp.club ?? [...(wp.career ?? [])].reverse().find((c) => c.club)?.club;
                  const on = chosen?.p.id === wp.p.id;
                  const name = (
                    <td className="left mk-who">
                      <span className="mk-who-in">
                        {!narrow && view === 'overview' && <CareerPortrait w={w} wp={wp} size={28} />}
                        <span className="mk-who-text">
                          <PlayerLink id={wp.p.id} />
                          {view === 'overview' && mode === 'free' && <span className="cr-sub">{code3(wp.nationality)}</span>}
                        </span>
                        {p.interest.band === 'wont' && view === 'overview' && (
                          <span className="cr-tag bad" title={`Won't consider your club: ${p.interest.reason}`}>
                            No
                          </span>
                        )}
                        {/* Unhappy: his morale face (GAME_FLOW §6.5: morale is a face, not a word). Shown since L1 moves morale. */}
                        {(wp.morale === 'low' || wp.morale === 'very low') && view === 'overview' && <MoraleFace m={wp.morale} size={18} />}
                      </span>
                    </td>
                  );
                  return (
                    <tr key={wp.p.id} className={`clickable ${on ? 'on' : ''}`} onClick={() => setSel(wp.p.id)} aria-selected={on}>
                      {view === 'overview' && (
                        <>
                          {name}
                          {mode === 'free' && (
                            <td className="left mk-club">
                              {lastClub ? (
                                <span className="mk-who-text">
                                  <ClubLink id={lastClub} />
                                  <span className="cr-sub">
                                    <CompLink id={leagueOf(w, lastClub).id} />
                                  </span>
                                </span>
                              ) : (
                                <span className="muted">—</span>
                              )}
                            </td>
                          )}
                          <td className="muted">{wp.p.position}</td>
                          <td>{ageAt(w, wp)}</td>
                          <td className="mk-stars-cell">
                            <Stars n={st.ability} kind="ability" size={narrow ? 8 : 10} />
                          </td>
                          <td className="mk-stars-cell">
                            <Stars n={st.potential} kind="potential" size={narrow ? 8 : 10} />
                          </td>
                          {mode === 'contracts' && <td>{one(l?.min)}</td>}
                          {mode === 'contracts' && <td>{wp.contract ? money(wp.contract.wage) : '—'}</td>}
                          <td>{p.interest.band === 'wont' ? '—' : money(p.demand)}</td>
                          <td className="left">
                            <InterestTag i={p.interest} />
                          </td>
                          {mode === 'free' ? (
                            <td className="left muted">{knowledge(w, wp)}</td>
                          ) : (
                            (() => {
                              const s = statusOf(w, wp, me.id, talks[wp.p.id], !!off?.letGo.includes(wp.p.id));
                              return <td className={`left mk-status ${s.tone}`}>{s.text}</td>;
                            })()
                          )}
                        </>
                      )}
                      {view === 'stats' && (
                        <>
                          <td className="muted">{wp.p.position}</td>
                          {name}
                          <td>{ageAt(w, wp)}</td>
                          <td>{l?.gp ?? '—'}</td>
                          <td>{one(l?.min)}</td>
                          <td>{one(l?.pts)}</td>
                          <td>{one(l?.reb)}</td>
                          <td>{one(l?.ast)}</td>
                          <td>{one(l?.stl)}</td>
                          <td>{one(l?.blk)}</td>
                          <td>{pctOf(l?.fg ?? null)}</td>
                          <td>{pctOf(l?.tp ?? null)}</td>
                          <td>{pctOf(l?.ft ?? null)}</td>
                        </>
                      )}
                      {view === 'attributes' && (
                        <>
                          <td className="muted">{wp.p.position}</td>
                          {name}
                          <td>
                            <RangeCell r={overallRange(w, wp)} />
                          </td>
                          {grp.attrs.map((a) => (
                            <td key={a.key}>
                              <RangeCell r={attrRange(w, wp, a.key)} />
                            </td>
                          ))}
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!sorted.length && (
              <span className="cr-sub">
                {mode === 'free' ? (filter.affordable ? 'No free agents fit these filters within your money. Turn off Affordable to see more.' : 'No free agents fit these filters.') : 'Everyone is under contract for next season.'}
              </span>
            )}
          </div>
          <Pager fit={fit} total={sorted.length} />
        </section>
        {chosen ? (
          <Panel key={chosen.p.id} w={w} wp={chosen} me={me} mode={mode} talk={talks[chosen.p.id]} gone={off?.letGo.includes(chosen.p.id)} actions={acts} nav={nav} />
        ) : (
          <section className="cr-card mk-panel cr-sub">Choose a player.</section>
        )}
      </div>
    </div>
  );
}

export function ContractsScreen({ w, nav, actions, focus }: { w: World; nav: Nav; actions: DealActions; focus?: string }) {
  return <MarketScreen w={w} nav={nav} actions={actions} mode="contracts" focus={focus} />;
}

export function FreeAgentsScreen({ w, nav, actions }: { w: World; nav: Nav; actions: DealActions }) {
  return <MarketScreen w={w} nav={nav} actions={actions} mode="free" />;
}
