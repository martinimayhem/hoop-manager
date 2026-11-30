import { boxName } from '../../components/BoxScoreTable';
// Home (reference sheet "Home"; GAME_FLOW §6.2; owner, 29 Nov 2026: built to the sheet). The inbox
// is the main panel: a paged message list and a reading pane with the message, its details and its
// actions. Beside it: the next game, a mini table (the playoffs during the postseason, as decided in
// W2b) and three tiles. The board's objective and job security wait for slice W7 (owner, 29 Nov
// 2026): their tiles show the season, the squad's mood and the squad's alerts. Built only from the
// design system; nothing scrolls, nothing is cut off.

import { CalendarDays, ChevronRight, FileText, Flag, MessageCircle, Newspaper, Play, Smile, Trophy, Users, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { shortDate } from '../../../game/season/calendar';
import { openDecisions } from '../../../game/season/contracts';
import { boxOf, compName, humanGames, humanGameToday, isKey, nextHumanGame, placeIn, playOf, seasonLine, table } from '../../../game/season/play';
import { BIG_LEAGUE, STAT_KEYS, type InboxItem, type SeasonGame } from '../../../game/season/types';
import { TOPIC_NAME } from '../../../game/life/chats';
import { avgOf, bandOf, BOND_NAME, bondOf, lifeOf, R, recentOf, roleOf } from '../../../game/life/life';
import { ROLE_NAME } from '../../../game/life/types';
import { money } from '../../../game/world/money';
import { clubById, competitionsOf } from '../../../game/world/query';
import type { Competition, World, WorldClub } from '../../../game/world/types';
import { Button, Face, Pager, Panel, Tabs } from '../../system';
import { ClubLink, CompLink, LinkedText, PlayerLink } from './links';
import { Badge, useFitRows } from './parts';
import { KeyTag, PlayoffOverview, situationLines } from './postseason';
import { RESPOND_EVENT } from './season';
import type { Nav } from './screens';

// ---------------------------------------------------------------------------
// Messages: who they are from, a subject, an icon

interface Msg {
  index: number;
  /** The player it is from (a link). */
  sender?: string;
  m: InboxItem;
  icon: LucideIcon;
  from: string;
  subject: string;
  open: boolean;
}

const firstSentence = (t: string) => (t.match(/^.*?[.!?](\s|$)/)?.[0] ?? t).trim();

function msgOf(w: World, m: InboxItem, index: number): Msg {
  const d = m.decision;
  const open = !!d && !d.done;
  if (d?.kind === 'chat') return { index, m, open, sender: d.player, icon: MessageCircle, from: w.players[d.player]?.p.name ?? 'Player', subject: `Wants to talk: ${TOPIC_NAME[d.topic].toLowerCase()}` };
  if (d?.kind === 'newContract') return { index, m, open, sender: d.player, icon: FileText, from: w.players[d.player]?.p.name ?? 'Player', subject: 'Wants a new contract' };
  if (d?.kind === 'option') return { index, m, open, sender: d.player, icon: FileText, from: w.players[d.player]?.p.name ?? 'Player', subject: 'Team option on next season' };
  switch (m.kind) {
    case 'result':
      return { index, m, open, icon: Play, from: 'Result', subject: m.text.split(', ')[0] };
    case 'draw': {
      const [cup, rest] = m.text.split(' draw, ');
      return { index, m, open, icon: Trophy, from: cup, subject: rest ? `Draw: ${rest.split(':')[0]}` : firstSentence(m.text) };
    }
    case 'post':
      return { index, m, open, icon: Trophy, from: 'Playoffs', subject: firstSentence(m.text) };
    case 'start':
    case 'end':
      return { index, m, open, icon: CalendarDays, from: 'Season', subject: firstSentence(m.text) };
    default: {
      const colon = m.text.indexOf(':');
      const head = colon > 0 && colon < 48 ? m.text.slice(0, colon) : firstSentence(m.text);
      return { index, m, open, icon: /^Contracts/.test(m.text) ? FileText : Newspaper, from: /^Contracts/.test(m.text) ? 'Assistant manager' : 'News', subject: head };
    }
  }
}

function when(w: World, day: number): string {
  const today = playOf(w).day;
  if (day < 0) return 'Preseason';
  if (day === today) return 'Today';
  if (today - day < 7 && today >= day) return shortDate(w.season, day).split(' ')[0];
  return shortDate(w.season, day).split(' ').slice(1).join(' ');
}

// ---------------------------------------------------------------------------

export function HomeScreen({ w, nav, onPrepare, onDecision, onRead }: { w: World; nav: Nav; onPrepare: () => void; onDecision?: (index: number, answer: 'talk' | 'refuse' | 'keep' | 'drop') => void; onRead?: (index: number) => void }) {
  const p = playOf(w);
  const me = clubById(w, w.human!.club)!;
  // Newest first, with messages that still need your answer on top (they block Continue: GAME_FLOW §3.3).
  const msgs = p.inbox.map((m, i) => msgOf(w, m, i)).reverse();
  msgs.sort((a, b) => Number(b.open) - Number(a.open));
  const unread = msgs.filter((x) => !x.m.read).length;
  const decisions = msgs.filter((x) => x.open).length;
  const [sel, setSel] = useState<number | null>(null);
  const chosen = msgs.find((x) => x.index === sel) ?? msgs[0];
  const box = useRef<HTMLDivElement>(null);
  const fit = useFitRows(msgs.length, '.ds-msgrow', p.inbox.length, box, 3);
  // "Respond" on Home: the first page, the message that waits opened and marked.
  const [respond, setRespond] = useState(0);
  useEffect(() => {
    const on = () => {
      fit.setPage(0);
      setRespond((n) => n + 1);
      const first = msgs.find((x) => x.open);
      if (first) setSel(first.index);
    };
    window.addEventListener(RESPOND_EVENT, on);
    return () => window.removeEventListener(RESPOND_EVENT, on);
  });
  // The message shown is read.
  useEffect(() => {
    if (chosen && !chosen.m.read) onRead?.(chosen.index);
  }, [chosen?.index]);
  return (
    <div className="cr-page cr-page-fill">
      <div className="ds-screen">
        <div className="ds-grid home">
          <Panel title="Inbox" aside={`${unread} new${decisions ? ` · ${decisions} ${decisions === 1 ? 'decision' : 'decisions'}` : ''}`} bodyClass="ds-inbox-b">
            <div className="ds-inbox">
              <div className="ds-msglist">
                <div className="ds-msgs" ref={box}>
                  {msgs.slice(fit.from, fit.to).map((x) => {
                    const current = x === chosen;
                    // A row opens its message; the names in it are links (GAME_FLOW §6.1b rule 9), so the
                    // row is a clickable box rather than a button. The open row is not clickable again.
                    const open = () => setSel(x.index);
                    return (
                      <div
                        key={x.index}
                        className={`ds-msgrow ${x.m.read ? '' : 'unread'} ${x.open ? `decision ${respond % 2 ? 'ask' : respond ? 'ask-again' : ''}` : ''}`}
                        aria-current={current}
                        {...(current ? {} : { role: 'button', tabIndex: 0, onClick: open, onKeyDown: (e: React.KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && open() })}
                      >
                        <span className="ds-msg-ic">
                          <x.icon size={16} aria-hidden="true" />
                        </span>
                        <span className="ds-msg-t">
                          <span className="ds-msg-from">
                            <span>{x.sender ? <PlayerLink id={x.sender} /> : <LinkedText text={x.from} />}</span>
                            <em style={{ fontStyle: 'normal' }}>{x.open ? 'Decision' : when(w, x.m.day)}</em>
                          </span>
                          <span className="ds-msg-subj">
                            <LinkedText text={x.subject} players={x.sender ? [x.sender] : []} />
                          </span>
                        </span>
                      </div>
                    );
                  })}
                  {!msgs.length && <p className="ds-muted" style={{ padding: 12, margin: 0 }}>No messages yet.</p>}
                </div>
                {fit.paged && (
                  <div className="ds-pager" role="navigation" aria-label="Messages">
                    <button disabled={fit.page === 0} onClick={() => fit.setPage(fit.page - 1)} aria-label="Previous page">
                      <ChevronRight size={18} style={{ transform: 'rotate(180deg)' }} aria-hidden="true" />
                    </button>
                    {fit.from + 1}–{fit.to} of {msgs.length}
                    <button disabled={fit.page >= fit.pages - 1} onClick={() => fit.setPage(fit.page + 1)} aria-label="Next page">
                      <ChevronRight size={18} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
              <Reader w={w} msg={chosen} nav={nav} onDecision={onDecision} onPrepare={onPrepare} />
            </div>
          </Panel>
          <div className="ds-stack">
            <NextGame w={w} me={me} nav={nav} onPrepare={onPrepare} />
            <MiniTable w={w} me={me} nav={nav} />
            <Tiles w={w} me={me} nav={nav} />
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The reading pane

function Reader({ w, msg, nav, onDecision, onPrepare }: { w: World; msg?: Msg; nav: Nav; onDecision?: (index: number, answer: 'talk' | 'refuse' | 'keep' | 'drop') => void; onPrepare: () => void }) {
  const p = playOf(w);
  const me = clubById(w, w.human!.club)!;
  if (!msg) {
    const next = nextHumanGame(w);
    return (
      <article className="ds-reader">
        <div className="ds-reader-h">
          <span className="ds-msg-ic big">
            <CalendarDays size={20} aria-hidden="true" />
          </span>
          <div>
            <h3>{p.phase === 'before' ? 'The season is about to start' : 'Nothing new'}</h3>
            <span className="ds-muted">
              <ClubLink id={me.id} />
            </span>
          </div>
        </div>
        <p>
          <LinkedText
            text={next ? `Your first game: ${next.home === me.id ? 'v' : 'at'} ${clubById(w, next.home === me.id ? next.away : next.home)?.name}, ${shortDate(w.season, next.day)}. Continue (top right) starts the season.` : 'Continue (top right) moves the season on.'}
          />
        </p>
      </article>
    );
  }
  const d = msg.m.decision;
  const pid = d?.player;
  const wp = pid ? w.players[pid] : undefined;
  const g = msg.m.game !== undefined ? p.games[msg.m.game] : undefined;
  return (
    <article className="ds-reader">
      <div className="ds-reader-h">
        <span className="ds-msg-ic big">
          <msg.icon size={20} aria-hidden="true" />
        </span>
        <div>
          <h3>
            <LinkedText text={msg.subject} players={msg.sender ? [msg.sender] : []} />
          </h3>
          <span className="ds-muted">
            {msg.sender ? <PlayerLink id={msg.sender} /> : <LinkedText text={msg.from} />}
            {msg.m.kind === 'result' && msg.m.text.includes(', ') ? <> · <LinkedText text={msg.m.text.split(', ').slice(1).join(', ')} /></> : ''} · <span className="ds-nowrap">{msg.m.day >= 0 ? shortDate(w.season, msg.m.day) : 'before the season'}</span>
          </span>
          {msg.open && <span className="ds-tag">Decision</span>}
        </div>
      </div>
      {/* A result says it all in its heading and details; anything else in words. */}
      {msg.m.kind !== 'result' && (
        <p>
          <LinkedText text={msg.m.text} players={[...me.roster, ...(pid ? [pid] : [])]} />
        </p>
      )}
      {g && <GameDetails w={w} g={g} />}
      {wp && d?.kind === 'chat' && (
        <table className="ds-tbl">
          <tbody>
            <tr>
              <td>{ROLE_NAME[roleOf(w, wp)]}</td>
              <td>
                {recentOf(w, wp.p.id).length ? `Now ${avgOf(recentOf(w, wp.p.id), R.min).toFixed(1)} min a game (last ${recentOf(w, wp.p.id).length})` : 'No games yet'}, expects {bandOf(w, wp, roleOf(w, wp))[0]}+
              </td>
            </tr>
            <tr>
              <td>
                <Face m={wp.morale} word />
              </td>
              <td>{BOND_NAME[bondOf(lifeOf(wp).rel)]}</td>
            </tr>
          </tbody>
        </table>
      )}
      {wp && d?.kind === 'newContract' && wp.contract && (
        <table className="ds-tbl">
          <tbody>
            <tr>
              <td>Wage now</td>
              <td>{money(wp.contract.wage)} a year</td>
            </tr>
            <tr>
              <td>Seasons left</td>
              <td>{wp.contract.years}</td>
            </tr>
          </tbody>
        </table>
      )}
      <div className="ds-reader-actions">
        {d && !d.done && d.kind === 'chat' && (
          <Button kind="primary" icon={MessageCircle} onClick={() => nav.go({ kind: 'chat', id: d.player })}>
            Talk to him
          </Button>
        )}
        {d && !d.done && d.kind === 'newContract' && onDecision && (
          <>
            <Button kind="primary" icon={FileText} onClick={() => onDecision(msg.index, 'talk')}>
              Open talks
            </Button>
            <Button onClick={() => onDecision(msg.index, 'refuse')}>Refuse</Button>
          </>
        )}
        {d && !d.done && d.kind === 'option' && onDecision && (
          <>
            <Button kind="primary" onClick={() => onDecision(msg.index, 'keep')}>
              Keep him
            </Button>
            <Button onClick={() => onDecision(msg.index, 'drop')}>Let the contract end</Button>
          </>
        )}
        {d?.done && <span className="ds-muted">{d.kind === 'chat' ? 'You talked to him.' : d.done === 'talk' ? 'You opened talks.' : d.done === 'keep' ? 'You kept him for next season.' : d.done === 'drop' ? 'His contract ends this summer.' : 'You refused.'}</span>}
        {g?.score && (
          <Button icon={Play} onClick={() => nav.go({ kind: 'game', id: String(g.id) })}>
            Box score
          </Button>
        )}
        {msg.m.kind === 'end' && (
          <Button kind="primary" onClick={() => nav.go({ kind: 'review' })}>
            Season review
          </Button>
        )}
        {humanGameToday(w) && msg.m.kind === 'start' && (
          <Button kind="primary" onClick={onPrepare}>
            Prepare for the game
          </Button>
        )}
      </div>
    </article>
  );
}

/** A result's details: the score by quarter and your top scorers. */
function GameDetails({ w, g }: { w: World; g: SeasonGame }) {
  const me = w.human!.club;
  const box = boxOf(w, g);
  if (!box) return null;
  const side = g.home === me ? 0 : 1;
  const pts = STAT_KEYS.indexOf('pts');
  const reb = [STAT_KEYS.indexOf('oreb'), STAT_KEYS.indexOf('dreb')];
  const ast = STAT_KEYS.indexOf('ast');
  const best = (s: 0 | 1) => [...box[s].lines].sort((a, b) => (b[pts + 1] as number) - (a[pts + 1] as number)).slice(0, 3);
  // Your three best scorers, then theirs.
  const top = [...best(side as 0 | 1), ...best((1 - side) as 0 | 1).slice(0, 1)];
  const them = clubById(w, side === 0 ? g.away : g.home);
  return (
    <table className="ds-tbl">
      <thead>
        <tr>
          <th className="l">Top scorers</th>
          <th>MIN</th>
          <th>PTS</th>
          <th>REB</th>
          <th>AST</th>
        </tr>
      </thead>
      <tbody>
        {top.map(([id, ...n]) => (
          <tr key={id}>
            <td className="l" style={{ whiteSpace: 'normal' }}>
              <PlayerLink id={id}>{boxName(w.players[id].p.name)}</PlayerLink>
              {!box[side].lines.some((l) => l[0] === id) && <span className="ds-muted"> · {them?.city}</span>}
            </td>
            <td>{Math.round(n[0] / 60)}</td>
            <td>{n[pts]}</td>
            <td>{n[reb[0]] + n[reb[1]]}</td>
            <td>{n[ast]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------------------
// Next game

/** A club's last five results (all competitions), oldest first. */
function lastFive(w: World, clubId: string): boolean[] {
  return (w.play?.games ?? [])
    .filter((g) => g.score && (g.home === clubId || g.away === clubId))
    .sort((a, b) => a.day - b.day || a.id - b.id)
    .slice(-5)
    .map((g) => (g.home === clubId ? g.score![0] > g.score![1] : g.score![1] > g.score![0]));
}

function mainComp(w: World, clubId: string, g?: SeasonGame): Competition | undefined {
  const comps = competitionsOf(w, clubId);
  if (g && g.comp === BIG_LEAGUE) return comps.find((c) => c.kind === 'bigLeague');
  return (g && comps.find((c) => c.id === g.comp)) ?? comps.find((c) => c.kind !== 'bigLeague') ?? comps[0];
}

function TeamSide({ w, club, g, right }: { w: World; club: WorldClub; g?: SeasonGame; right?: boolean }) {
  const comp = mainComp(w, club.id, g);
  const row = comp ? table(w, comp.id).find((r) => r.club === club.id) : undefined;
  const form = lastFive(w, club.id);
  const t = (
    <span className="ds-team-t">
      <b>
        <ClubLink id={club.id} />
      </b>
      <span className="ds-muted">
        {row ? `${row.won}–${row.lost}` : '0–0'}
        {comp ? ` · ${placeIn(w, comp.id, club.id)}` : ''}
      </span>
      {form.length > 0 && (
        <span className="ds-results" aria-label={`Last ${form.length}: ${form.map((x) => (x ? 'won' : 'lost')).join(', ')}`}>
          {form.map((x, i) => (
            <span key={i} className={`ds-r ${x ? 'w' : 'l'}`}>
              {x ? 'W' : 'L'}
            </span>
          ))}
        </span>
      )}
    </span>
  );
  return (
    <div className={`ds-team ${right ? 'right' : ''}`}>
      {!right && <Badge club={club} size={44} />}
      {t}
      {right && <Badge club={club} size={44} />}
    </div>
  );
}

function NextGame({ w, me, nav, onPrepare }: { w: World; me: WorldClub; nav: Nav; onPrepare: () => void }) {
  const p = playOf(w);
  const next = nextHumanGame(w);
  const today = humanGameToday(w);
  if (p.offseason)
    return (
      <Panel title="Before the season">
        <span className="ds-text-2">
          {p.offseason.step === 'contracts'
            ? 'Some of your players’ contracts have run out: offer each a new deal or let him go. Then you sign free agents, before the other clubs.'
            : 'Sign free agents: you go first, then the other clubs. You need 13 players to start the season.'}
        </span>
        <span className="ds-muted">Continue (top right) takes you there{openDecisions(w).length ? ', once you have answered your inbox' : ''}.</span>
      </Panel>
    );
  if (!next) {
    const lines = situationLines(w);
    return (
      <Panel title={p.phase === 'review' ? 'Season over' : 'Your season'}>
        {lines.map((l) => (
          <span key={l} className="ds-text-2">
            <LinkedText text={l} />
          </span>
        ))}
        {p.phase === 'review' && (
          <Button kind="primary" onClick={() => nav.go({ kind: 'review' })}>
            Season review
          </Button>
        )}
        {!lines.length && p.phase !== 'review' && <span className="ds-muted">No games left.</span>}
      </Panel>
    );
  }
  const home = next.home === me.id;
  const opp = clubById(w, home ? next.away : next.home)!;
  // When they last met this season, and the man to watch: their top scorer.
  const met = humanGames(w)
    .filter((g) => g.score && (g.home === opp.id || g.away === opp.id))
    .slice(-1)[0];
  const watch = opp.roster
    .map((id) => ({ id, s: seasonLine(w, id) }))
    .filter((x) => x.s && x.s.games)
    .sort((a, b) => b.s!.pts / b.s!.games - a.s!.pts / a.s!.games)[0];
  return (
    <Panel
      title={today ? 'Your game today' : 'Next game'}
      aside={
        <>
          {/* "Today" is in the title; the competition by its short name (it must fit beside it at 1024 wide). */}
          {today ? '' : `${shortDate(w.season, next.day)} · `}
          <CompLink id={next.comp} name={compName(w, next.comp).replace('Big League · ', 'BL ').replace(/^(?!Big )(.+) League$/, '$1')} />
          {next.label ? `, ${next.label.toLowerCase()}` : ''}
        </>
      }
    >
      <div className="ds-vs">
        <TeamSide w={w} club={home ? me : opp} g={next} />
        <span className="ds-vs-mid">v</span>
        <TeamSide w={w} club={home ? opp : me} g={next} right />
      </div>
      <div className="ds-next-foot">
        <span className="ds-muted">Last met</span>
        {met ? (
          <button className="ds-btn ds-btn-text" style={{ height: 'auto', padding: 0 }} onClick={() => nav.go({ kind: 'game', id: String(met.id) })}>
            {(met.home === me.id ? met.score![0] > met.score![1] : met.score![1] > met.score![0]) ? 'Won' : 'Lost'} {met.home === me.id ? met.score![0] : met.score![1]}–{met.home === me.id ? met.score![1] : met.score![0]}, {shortDate(w.season, met.day).split(' ').slice(1).join(' ')}
          </button>
        ) : (
          <span className="ds-text-2">not yet this season</span>
        )}
        {isKey(w, next) && <KeyTag />}
        {watch && (
          <span style={{ marginLeft: 'auto' }} className="ds-row">
            <span className="ds-muted">Watch</span>
            <b>
              <PlayerLink id={watch.id} />
            </b>
            <span className="ds-muted">{(watch.s!.pts / watch.s!.games).toFixed(1)} pts</span>
          </span>
        )}
        {today && (
          <Button kind="primary" onClick={onPrepare}>
            Prepare for the game
          </Button>
        )}
      </div>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Mini table: a tab per competition; the playoffs once they have begun (a switch to the table)

function MiniTable({ w, me, nav }: { w: World; me: WorldClub; nav: Nav }) {
  const comps = competitionsOf(w, me.id);
  const [tab, setTab] = useState(comps[0]?.id ?? '');
  const comp = comps.find((c) => c.id === tab) ?? comps[0];
  const rows = comp ? table(w, comp.id) : [];
  const hasPost = !!comp && (w.play?.ties ?? []).some((t) => t.comp === comp.id);
  const [asTable, setAsTable] = useState<Record<string, boolean>>({});
  const post = hasPost && !asTable[comp.id];
  const box = useRef<HTMLDivElement>(null);
  const fit = useFitRows(rows.length, '.ds-mini tbody tr', comp?.id, box, 2);
  // Open on the page with your club.
  const mine = Math.max(0, rows.findIndex((r) => r.club === me.id));
  const jumped = useRef<string | null>(null);
  useEffect(() => {
    const key = `${comp?.id}|${fit.size}`;
    if (!fit.paged || fit.size <= 0 || jumped.current === key) return;
    jumped.current = key;
    if (mine >= fit.size) fit.setPage(Math.floor(mine / fit.size));
  });
  if (!comp) return null;
  const cuts = comp.kind === 'bigLeague' ? { good: 6, warn: 10, labels: ['Playoffs', 'Play-in'] } : comp.kind === 'nationalLeague' && comp.tier === 1 ? { good: 8, warn: 0, labels: ['Playoffs'] } : null;
  const switcher = hasPost && (
    <Tabs
      label="Playoffs or table"
      value={post ? 'post' : 'table'}
      onChange={(v) => setAsTable((s) => ({ ...s, [comp.id]: v === 'table' }))}
      tabs={[
        { id: 'post', label: 'Playoffs' },
        { id: 'table', label: 'Table' },
      ]}
    />
  );
  return (
    <section className="ds-panel fill">
      <div className="ds-tabs-h">
        <Tabs label="Your competitions" value={comp.id} onChange={setTab} tabs={comps.map((c) => ({ id: c.id, label: c.kind === 'bigLeague' ? 'Big League' : c.name }))} />
        <span className="ds-grow" />
        <Button kind="text" onClick={() => nav.go({ kind: 'competition', id: comp.id })}>
          Full table <ChevronRight size={16} aria-hidden="true" />
        </Button>
      </div>
      <div className="ds-panel-b" ref={post ? undefined : box}>
        {post ? (
          <>
            <PlayoffOverview w={w} comp={comp.id} nav={nav} />
            <div className="ds-row ds-push">{switcher}</div>
          </>
        ) : (
          <>
            <table className="ds-tbl ds-mini">
              <thead>
                <tr>
                  <th>#</th>
                  <th className="l">Club</th>
                  <th>W</th>
                  <th>L</th>
                  <th>PCT</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(fit.from, fit.to).map((r, k) => {
                  const n = fit.from + k + 1;
                  const club = clubById(w, r.club)!;
                  return (
                    <tr key={r.club} className={`${r.club === me.id ? 'me' : ''} ${cuts && n === cuts.good ? 'cut' : cuts && n === cuts.warn ? 'cut2' : ''}`}>
                      <td className="ds-muted">{n}</td>
                      <td className="l">
                        <span className="ds-club">
                          <Badge club={club} size={22} />
                          <ClubLink id={club.id} />
                        </span>
                      </td>
                      <td>{r.won}</td>
                      <td>{r.lost}</td>
                      <td>{r.played ? r.pct.toFixed(3).replace(/^0/, '') : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="ds-row ds-push">
              {cuts && (
                <span className="ds-key">
                  <span>
                    <i style={{ background: 'var(--ds-good)' }} />
                    {cuts.labels[0]}
                  </span>
                  {cuts.warn > 0 && (
                    <span>
                      <i style={{ background: 'var(--ds-warn)' }} />
                      {cuts.labels[1]}
                    </span>
                  )}
                </span>
              )}
              {switcher}
              <span className="ds-grow" />
              <Pager label="Table pages" page={fit.page} pages={fit.pages} onPage={fit.setPage} />
            </div>
          </>
        )}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Tiles: the season, the squad's mood, the squad's alerts (the board's two wait for W7)

function Tiles({ w, me, nav }: { w: World; me: WorldClub; nav: Nav }) {
  const comp = mainComp(w, me.id);
  const row = comp ? table(w, comp.id).find((r) => r.club === me.id) : undefined;
  const squad = me.roster.map((id) => w.players[id]);
  const happy = squad.filter((x) => x.morale === 'good' || x.morale === 'superb').length;
  const unhappy = squad.filter((x) => x.morale === 'low' || x.morale === 'very low').length;
  const expiring = squad.filter((x) => (x.contract?.years ?? 0) === 1).length;
  const atRisk = squad.reduce((s, x) => s + lifeOf(x).promises.filter((pr) => pr.state === 'risk' || pr.state === 'broken').length, 0);
  const asking = openDecisions(w).length;
  return (
    <div className="ds-tiles three">
      <button className="ds-tile" onClick={() => comp && nav.go({ kind: 'competition', id: comp.id })}>
        <span className="k">
          <Flag size={16} aria-hidden="true" />
          Season
        </span>
        <span className="v">
          {comp ? placeIn(w, comp.id, me.id) : '—'} <small>{row ? `${row.won}–${row.lost}` : ''}</small>
        </span>
      </button>
      <button className="ds-tile" onClick={() => nav.go({ kind: 'squad' })}>
        <span className="k">
          <Smile size={16} aria-hidden="true" />
          Squad mood
        </span>
        <span className="v">
          <span className="ds-good">{happy} happy</span>
          <small className={unhappy ? 'ds-warn' : ''}>{unhappy} unhappy</small>
        </span>
      </button>
      <button className="ds-tile" onClick={() => nav.go({ kind: 'squad' })}>
        <span className="k">
          <Users size={16} aria-hidden="true" />
          Squad
        </span>
        <span className="v">
          {asking ? <span className="ds-warn">{asking} waiting</span> : atRisk ? <span className="ds-warn">{atRisk} promise{atRisk === 1 ? '' : 's'} at risk</span> : <span>All settled</span>}
          <small>{expiring} expiring</small>
        </span>
      </button>
    </div>
  );
}

