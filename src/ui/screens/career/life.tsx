// The player page's L1 tabs (slice L1, reference sheet "Happiness"; GAME_FLOW §6.2): Happiness (morale
// with its reasons and trend, role and promises, the relationship with you), Season stats and Career.
// Built only from the design system (src/ui/system), as every L1 screen.

import { Handshake, MessageCircle, Users } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { shortDate } from '../../../game/season/calendar';
import { compName, playOf, seasonLine, statsOf, type SeasonLine } from '../../../game/season/play';
import { STAT_KEYS, type SeasonGame } from '../../../game/season/types';
import { avgOf, BOND_NAME, BOND_NOTE, bondOf, lastResults, lifeOf, moraleView, nextLifeDay, promiseWhat, R, recentOf, roleOf } from '../../../game/life/life';
import { ROLE_NAME, type LifePromise } from '../../../game/life/types';
import { clubById } from '../../../game/world/query';
import type { World, WorldPlayer } from '../../../game/world/types';
import { Face, FormPills, Kv, Label, Pager, Panel, PromiseCard, ProsCons, TrendBars } from '../../system';
import { ClubLink, CompLink } from './links';

const one = (x: number) => x.toFixed(1);
const pct = (m: number, a: number) => (a ? ((100 * m) / a).toFixed(1) : '—');

// ---------------------------------------------------------------------------
// Happiness

const PROMISE_LABEL: Record<LifePromise['kind'], string> = { role: 'Promised role', minutes: 'Promised minutes', position: 'Promised position', start: 'Promised start' };

function promiseNote(w: World, p: LifePromise): string {
  const day = (stamp: number) => shortDate(w.season, stamp - w.season * 365);
  if (p.state === 'broken') return `Broken${p.note ? `: ${p.note}` : ''}`;
  if (p.kind === 'start') {
    const g = p.game !== undefined ? w.play?.games[p.game] : undefined;
    return g ? `On ${shortDate(w.season, g.day)}` : 'The next game';
  }
  if (p.state === 'kept') return `Kept: ${p.note ?? ''}`;
  if (p.state === 'risk') return `At risk: ${p.note ?? ''}`;
  return `Judged from ${day(p.from)}`;
}

export function HappinessTab({ w, wp, talk }: { w: World; wp: WorldPlayer; /** "Talk to him" (slice L1 part 3). */ talk?: ReactNode }) {
  const life = lifeOf(wp);
  const view = moraleView(w, wp);
  const good = view.reasons.filter((r) => r.value > 0);
  const bad = view.reasons.filter((r) => r.value < 0);
  const line = seasonLine(w, wp.p.id);
  const bond = bondOf(life.rel);
  const role = roleOf(w, wp);
  const [lo] = view.band;
  const p = playOf(w);
  const next = nextLifeDay(p.day);
  const trend = life.trend.length ? life.trend : [life.score];
  const bondTone = bond === 'distant' || bond === 'cool' ? 'ds-bad' : bond === 'respects' ? '' : 'ds-good';
  return (
    <div className="ds-grid cols-3">
      <Panel title="Happiness" aside={<Face m={wp.morale} word />}>
        <Label tone="good">Positives</Label>
        {good.length ? <ProsCons items={good.map((r) => ({ text: r.text, good: true }))} /> : <span className="ds-muted">Nothing in particular.</span>}
        <Label tone="bad">Negatives</Label>
        {bad.length ? <ProsCons items={bad.map((r) => ({ text: r.text, good: false }))} /> : <span className="ds-muted">Nothing in particular.</span>}
        {view.notes.map((n) => (
          <span key={n} className="ds-muted">
            {n}
          </span>
        ))}
        <div className="ds-push">
          <TrendBars label={`Last ${trend.length === 1 ? 'week' : `${trend.length} weeks`}`} values={trend} />
        </div>
      </Panel>
      <Panel title="Playing time" aside="This season">
        <Kv k="Squad role" note={line && line.games ? `${one(line.seconds / 60 / line.games)} min · ${line.games} games` : 'No games yet'}>
          {ROLE_NAME[role]}
        </Kv>
        <span className="ds-muted">{life.role ? 'Agreed in his contract.' : 'From his place in the squad.'}</span>
        {life.promises.map((x, i) => (
          <PromiseCard key={i} state={x.state} label={PROMISE_LABEL[x.kind]} what={promiseWhat(x, w)} note={promiseNote(w, x)} />
        ))}
        {!life.promises.length && <span className="ds-muted">No promises made.</span>}
        <PromiseCard state="open" label={`He expects (next ${5} games)`} what={role === 'bench' || role === 'prospect' ? `${ROLE_NAME[role]}${lo > 0 ? `, ${lo}+ min` : ', some minutes'}` : `${ROLE_NAME[role]}, ${lo}+ min`} note={p.phase === 'regular' ? `Checked again on ${shortDate(w.season, next)}` : 'Checked every week of the season'} />
      </Panel>
      <Panel title="You and him">
        <Kv k="Relationship" note={BOND_NOTE[bond]}>
          <span className={bondTone}>{BOND_NAME[bond]}</span>
        </Kv>
        <Label>Recent talks</Label>
        {life.events.length ? (
          <ProsCons
            items={[...life.events].reverse().map((e) => ({
              text: `${shortDate(w.season, e.at - w.season * 365)}: ${e.text}`,
              good: e.good !== false,
              icon: e.kind === 'chat' ? MessageCircle : e.kind === 'meeting' ? Users : Handshake,
            }))}
          />
        ) : (
          <span className="ds-muted">Nothing yet.</span>
        )}
        {talk && <div className="ds-push">{talk}</div>}
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Season stats: per competition this season, then his last five games (FM: Player > Stats)

export function SeasonStatsTab({ w, wp, onGame }: { w: World; wp: WorldPlayer; /** Opens a game's box score. */ onGame?: (id: number) => void }) {
  const stats = w.play?.stats ?? {};
  const keys = Object.keys(stats).filter((k) => stats[k][wp.p.id]?.[0]);
  const row = (label: ReactNode, s: SeasonLine | null, total = false) =>
    s && (
      <tr className={total ? 'total' : ''}>
        <td>{label}</td>
        <td>{s.games}</td>
        <td>{one(s.seconds / 60 / s.games)}</td>
        <td>{one(s.pts / s.games)}</td>
        <td>{one((s.oreb + s.dreb) / s.games)}</td>
        <td>{one(s.ast / s.games)}</td>
        <td>{one(s.stl / s.games)}</td>
        <td>{one(s.blk / s.games)}</td>
        <td>{pct(s.fgm, s.fga)}</td>
        <td>{pct(s.tpm, s.tpa)}</td>
        <td>{pct(s.ftm, s.fta)}</td>
      </tr>
    );
  const compCell = (k: string) => {
    const [comp, post] = k.split('|');
    const exists = w.competitions.some((c) => c.id === comp);
    const name = `${compName(w, comp)}${post ? ' playoffs' : ''}`;
    return exists ? <CompLink id={comp} name={name} /> : name;
  };
  // His last games, matched with his club's (newest first).
  const recent = recentOf(w, wp.p.id);
  const clubGames: SeasonGame[] = wp.club ? (w.play?.games ?? []).filter((g) => g.score && (g.home === wp.club || g.away === wp.club)).sort((a, b) => b.day - a.day || b.id - a.id).slice(0, recent.length) : [];
  const last = [...recent].reverse().map((r, i) => ({ r, g: clubGames[i] }));
  return (
    <div className="ds-stack ds-grow">
      <Panel title="This season" aside="Per game">
        {keys.length ? (
          <table className="ds-tbl">
            <thead>
              <tr>
                <th>Competition</th>
                <th>GP</th>
                <th>MIN</th>
                <th>PTS</th>
                <th>REB</th>
                <th>AST</th>
                <th>STL</th>
                <th>BLK</th>
                <th>FG%</th>
                <th>3P%</th>
                <th>FT%</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((k) => (
                <SeasonRow key={k}>{row(compCell(k), seasonLine(w, wp.p.id, k))}</SeasonRow>
              ))}
              {keys.length > 1 && row('All', seasonLine(w, wp.p.id), true)}
            </tbody>
          </table>
        ) : (
          <span className="ds-muted">No games this season yet.</span>
        )}
      
        {wp.club && wp.status === 'club' && last.length > 0 && (
          <div className="ds-row wrap">
            <span className="ds-muted">Last {last.length}</span>
            <FormPills
              label={`His last ${last.length} games`}
              games={[...last].reverse().map(({ r, g }) => {
                const home = !!g && g.home === wp.club;
                const opp = g ? clubById(w, home ? g.away : g.home)?.name ?? '?' : '?';
                const won = !!g && (home ? g.score![0] > g.score![1] : g.score![1] > g.score![0]);
                const score = g ? `${home ? g.score![0] : g.score![1]}–${home ? g.score![1] : g.score![0]}` : '';
                return {
                  pts: r[R.min] ? r[R.pts] : null,
                  won,
                  say: `${g ? shortDate(w.season, g.day) : ''} ${home ? 'v' : 'at'} ${opp}, ${won ? 'won' : 'lost'} ${score}: ${r[R.min] ? `${one(r[R.min])} min, ${r[R.pts]} pts, ${r[R.reb]} reb, ${r[R.ast]} ast${r[R.started] ? ', started' : ''}` : 'did not play'}`,
                  onOpen: g && onGame ? () => onGame(g.id) : undefined,
                };
              })}
            />
            <span className="ds-muted">
              {one(avgOf(recent, R.min))} min, {one(avgOf(recent, R.pts))} pts a game · started {recent.filter((x) => x[R.started]).length} · club won {lastResults(w, wp.club).won} of {lastResults(w, wp.club).played}
            </span>
          </div>
        )}
      </Panel>
    </div>
  );
}const SeasonRow = ({ children }: { children: ReactNode }) => <>{children}</>;

// ---------------------------------------------------------------------------
// Career: every season he played, this one first (FM: Player > History)

const CAREER_PAGE = 10;

export function CareerTab({ w, wp }: { w: World; wp: WorldPlayer }) {
  const [page, setPage] = useState(0);
  const now = seasonLine(w, wp.p.id);
  const rows: { season: number; club?: string; s: SeasonLine | null }[] = [
    ...(now && now.games ? [{ season: w.season, club: wp.club, s: now }] : []),
    ...[...(wp.career ?? [])].reverse().map((c) => ({ season: c.season, club: c.club, s: c.t[0] ? { games: c.t[0], ...statsOf(c.t.slice(1)) } : null })),
  ];
  const pages = Math.max(1, Math.ceil(rows.length / CAREER_PAGE));
  const shown = rows.slice(page * CAREER_PAGE, (page + 1) * CAREER_PAGE);
  const tot = rows.reduce(
    (a, r) => {
      if (!r.s) return a;
      a.games += r.s.games;
      for (const k of STAT_KEYS) a.t[k] += r.s[k];
      return a;
    },
    { games: 0, t: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as Record<(typeof STAT_KEYS)[number], number> },
  );
  return (
    <Panel title="Career" aside="Per game, all competitions" fill footer={pages > 1 ? <Pager label="Seasons" page={page} pages={pages} onPage={setPage} /> : undefined}>
      {rows.length ? (
        <table className="ds-tbl">
          <thead>
            <tr>
              <th>Season</th>
              <th className="l">Club</th>
              <th>GP</th>
              <th>MIN</th>
              <th>PTS</th>
              <th>REB</th>
              <th>AST</th>
              <th>FG%</th>
              <th>3P%</th>
              <th>FT%</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={`${r.season}-${r.club}`}>
                <td>
                  {r.season}–{String(r.season + 1).slice(2)}
                </td>
                <td className="l">{r.club && clubById(w, r.club) ? <ClubLink id={r.club} /> : '—'}</td>
                {r.s ? (
                  <>
                    <td>{r.s.games}</td>
                    <td>{one(r.s.seconds / 60 / r.s.games)}</td>
                    <td>{one(r.s.pts / r.s.games)}</td>
                    <td>{one((r.s.oreb + r.s.dreb) / r.s.games)}</td>
                    <td>{one(r.s.ast / r.s.games)}</td>
                    <td>{pct(r.s.fgm, r.s.fga)}</td>
                    <td>{pct(r.s.tpm, r.s.tpa)}</td>
                    <td>{pct(r.s.ftm, r.s.fta)}</td>
                  </>
                ) : (
                  <td colSpan={8} className="ds-muted">
                    Did not play
                  </td>
                )}
              </tr>
            ))}
            {rows.length > 1 && tot.games > 0 && (
              <tr className="total">
                <td>Career</td>
                <td />
                <td>{tot.games}</td>
                <td>{one(tot.t.seconds / 60 / tot.games)}</td>
                <td>{one(tot.t.pts / tot.games)}</td>
                <td>{one((tot.t.oreb + tot.t.dreb) / tot.games)}</td>
                <td>{one(tot.t.ast / tot.games)}</td>
                <td>{pct(tot.t.fgm, tot.t.fga)}</td>
                <td>{pct(tot.t.tpm, tot.t.tpa)}</td>
                <td>{pct(tot.t.ftm, tot.t.fta)}</td>
              </tr>
            )}
          </tbody>
        </table>
      ) : (
        <span className="ds-muted">No seasons played yet.</span>
      )}
    </Panel>
  );
}
