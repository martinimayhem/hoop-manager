// Contract talks (slice L1 part 4; reference sheets "Promises" and "Terms"; WORLD_SPEC §7.4). Left: who
// he is, his patience and last words, his interest with its reasons, your squad's roles. Centre: the
// stage, promises first, then the terms with his likely answer before you propose. Right: the
// assistant's report. On narrow screens the report is a third tab in the centre. Built only from the
// design system.

import { Lock, LockOpen, Plus, RotateCcw, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { bandOf, roleOf } from '../../../game/life/life';
import { reportOn } from '../../../game/life/report';
import { ROLE_NAME, ROLES, type Role } from '../../../game/life/types';
import { INTEREST_LABEL, minimumDeal, roomAfter, talksClosed } from '../../../game/season/contracts';
import { lastLine } from '../../../game/season/market';
import {
  agreePromises,
  backToPromises,
  firstPromises,
  firstTerms,
  leaveTalks,
  minutesChoices,
  openTalks,
  propose,
  replyTo,
  situation,
  stepsDown,
  suggest,
  talksWith,
  TALKS,
  yearlyAsk,
  type Agreed,
  type Terms,
} from '../../../game/season/talks';
import { MAX_CONTRACT, money, tidy } from '../../../game/world/money';
import type { World } from '../../../game/world/types';
import { useMedia } from '../../components/useMedia';
import { Button, Dropdown, Label, Panel, ProsCons, Stepper, Tabs } from '../../system';
import { LinkedText, PlayerLink } from './links';
import { CareerPortrait, code3 } from './parts';
import { RankList, seenBy, Verdict } from './report';

const POSITION_NAME = { PG: 'Point guard (PG)', SG: 'Shooting guard (SG)', SF: 'Small forward (SF)', PF: 'Power forward (PF)', C: 'Centre (C)' } as const;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const signed = (x: number) => (x < 0 ? `−${money(-x)}` : money(x));

/** One line of the stage: a lock (he insists), its name and note, the control. */
function Row({ label, note, locked, children }: { label: ReactNode; note?: ReactNode; locked?: boolean; children: ReactNode }) {
  return (
    <div className="ds-trow">
      <span className={`ds-trow-lock ${locked ? 'on' : ''}`} title={locked ? 'He insists on this' : 'Open to talk about'}>
        {locked ? <Lock size={18} aria-label="He insists on this" /> : <LockOpen size={18} aria-label="Open to talk about" />}
      </span>
      <span className="ds-trow-t">
        <b>{label}</b>
        {note && <small className="ds-muted">{note}</small>}
      </span>
      <span className="ds-trow-c">{children}</span>
    </div>
  );
}

function Patience({ left, max }: { left: number; max: number }) {
  return (
    <div className="ds-row wrap">
      <span className="ds-muted">Patience</span>
      <span className="ds-pat" role="img" aria-label={`Patience ${left} of ${max}`}>
        {Array.from({ length: max }, (_, i) => (
          <i key={i} className={i < left ? (left <= 1 ? 'on bad' : left <= 2 ? 'on warn' : 'on') : ''} />
        ))}
      </span>
      <span className="ds-muted ds-nowrap">
        {left} of {max}
      </span>
    </div>
  );
}

type Stage = 'promises' | 'terms' | 'report';

export function TalksScreen({ w, id, onWorld, onEnd }: { w: World; id: string; /** The world after a step of the talks (saved by the caller). */ onWorld: (w: World) => void; onEnd: () => void }) {
  const narrow = useMedia('(max-width: 1100px)');
  const wp = w.players[id];
  const closed = wp && w.human ? talksClosed(w, wp, w.human.club) : null;
  const n = talksWith(w, id);
  // Talks open when you arrive (unless he won't talk).
  useEffect(() => {
    if (wp && w.human && !closed && (!n || n.done)) onWorld(openTalks(w, id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const s = useMemo(() => (wp && w.human ? situation(w, id) : null), [w, id, wp]);
  const [agreed, setAgreed] = useState<Agreed | null>(null);
  const [terms, setTerms] = useState<Terms | null>(null);
  const [view, setView] = useState<Stage | null>(null);
  if (!wp || !s) return null;
  const a = agreed ?? n?.agreed ?? firstPromises(s);
  const firstT = firstTerms(w, s, a);
  const t = terms ?? n?.last ?? firstT;
  const stage: Stage = view ?? (n?.stage === 'terms' ? 'terms' : 'promises');
  const done = n?.done;
  const report = reportOn(w, wp, seenBy(w, wp));

  const left = (
    <div className="ds-stack">
      <Panel>
        <div className="ds-who">
          <CareerPortrait w={w} wp={wp} size={56} />
          <div>
            <span className="ds-who-name ds-ellipsis">
              <PlayerLink id={id} />
            </span>
            <span className="ds-muted">
              {wp.p.position} · {w.season - wp.born} · {code3(wp.nationality)} · {s.own ? 'your player' : wp.status === 'free' ? 'free agent' : 'other club'}
            </span>
          </div>
        </div>
        {s.under && wp.contract && (
          <span className="ds-muted">
            Earns <b className="ds-text">{money(wp.contract.wage)}</b> a year to {w.season + wp.contract.years}
          </span>
        )}
        {n && <Patience left={n.patience} max={n.max} />}
        <div className="ds-quote">{closed && !n ? `He won't talk: ${closed}.` : (n?.words ?? '')}</div>
      </Panel>
      <Panel title="His interest" aside={<span className={`ds-chip ds-int-${s.p.interest.band}`}>{INTEREST_LABEL[s.p.interest.band]}</span>}>
        <ProsCons tight items={s.p.interest.factors.map((f) => ({ text: <LinkedText text={f.text[0].toUpperCase() + f.text.slice(1)} />, good: f.good }))} />
      </Panel>
      <Panel title="Squad roles" aside={`${s.club.roster.length} players`} fill>
        <RoleCounts w={w} club={s.club.id} id={id} chosen={a.role} />
      </Panel>
    </div>
  );

  const reportBody = (
    <>
      <Verdict r={report} />
      <Label tone="good">Pros</Label>
      {report.pros.length ? <ProsCons tight items={report.pros.slice(0, 4).map((text) => ({ text, good: true }))} /> : <span className="ds-muted">Nothing that stands out.</span>}
      <Label tone="bad">Cons</Label>
      {report.cons.length ? <ProsCons tight items={report.cons.slice(0, 3).map((text) => ({ text, good: false }))} /> : <span className="ds-muted">No clear weakness.</span>}
      <LastSeason w={w} id={id} />
      <Label>{`Among your ${wp.p.position}`}</Label>
      <RankList w={w} wp={wp} linkHim />
    </>
  );
  const reportPanel = (
    <Panel title="Coach report" aside="Assistant" fill>
      {reportBody}
    </Panel>
  );

  const step = Math.max(10_000, tidy(s.p.demand * 0.05));
  const reply = n && !done ? replyTo(w, s, a, t) : null;
  const ask = yearlyAsk(s, a, t);
  const down = stepsDown(wp, s.wanted, a.role);
  const [lo, hi] = bandOf(w, { ...wp, club: s.me }, a.role);
  const roleOptions: Role[] = ROLES.filter((r) => r !== 'prospect' || w.season - wp.born < 21);
  const r0 = roomAfter(w, s.club, wp, 0, 0);
  const thisSeason = (a.start === 'next' && s.canStartNext ? s.current : t.wage) + t.bonus;
  const nextSeason = a.start === 'next' && s.canStartNext ? t.wage : t.years >= 2 ? tidy(t.wage * (1 + t.raise)) : 0;
  const counts = roleCountsOf(w, s.club.id, id);
  const starterRole = a.role === 'star' || a.role === 'starter';
  const promised = starterRole ? counts.star + counts.starter + 1 : counts[a.role] + 1;
  const set = (x: Partial<Terms>) => setTerms({ ...t, ...x });

  const ended = done && (
    <div className="ds-stack">
      <div className={`ds-answer ${done === 'signed' ? 'good' : 'bad'}`}>
        <Label tone={done === 'signed' ? 'good' : 'bad'}>{done === 'signed' ? 'Signed' : 'He walked out'}</Label>
        {done === 'signed'
          ? `${wp.p.name} signed: ${money(n!.last!.wage)} a year to ${w.season + n!.last!.years}${n!.last!.bonus ? `, ${money(n!.last!.bonus)} signing bonus` : ''}. His role (${ROLE_NAME[n!.agreed!.role].toLowerCase()}) and promises are judged every week.`
          : `No talks with him for ${TALKS.walkDays} days (or the rest of this window).`}
      </div>
      {done === 'signed' && n?.last && n.agreed && <Agreement w={w} t={n.last} a={n.agreed} budget={s.budget} />}
    </div>
  );

  const promisesBody = (
    <>
      <Row label="Role in the squad" note={`He wants: ${ROLE_NAME[s.wanted]}.${down ? ` ${ROLE_NAME[a.role]} costs about +${pct(TALKS.roleUp[Math.min(2, down)])} on his demand.` : ''}`}>
        <Dropdown label="Role in the squad" value={a.role} options={roleOptions.map((r) => ({ id: r, label: ROLE_NAME[r] }))} onChange={(r) => setAgreed({ ...a, role: r, minutes: null })} />
      </Row>
      <Row label="Position" note={`He also plays ${s.second}; nowhere else.`}>
        <Dropdown label="Position" value={a.position} options={[wp.p.position, s.second].map((p) => ({ id: p, label: POSITION_NAME[p] }))} onChange={(p) => setAgreed({ ...a, position: p })} />
      </Row>
      <Row label="Contract starts" note={a.start === 'next' ? 'He stays on his current deal until then.' : undefined}>
        {s.canStartNext ? (
          <Dropdown label="Contract starts" value={a.start} options={[{ id: 'now', label: 'Immediately' }, { id: 'next', label: 'Next season' }]} onChange={(x) => setAgreed({ ...a, start: x })} />
        ) : (
          <span className="ds-trow-fixed">Immediately</span>
        )}
      </Row>
      <Row label="Minutes" note="Optional: a promise you will be judged on">
        <Dropdown
          label="Minutes"
          value={String(a.minutes ?? 'none')}
          options={[{ id: 'none', label: 'No promise' }, ...minutesChoices(lo, hi).map((m) => ({ id: String(m), label: `About ${m} a game` }))]}
          onChange={(x) => setAgreed({ ...a, minutes: x === 'none' ? null : Number(x) })}
        />
      </Row>
      <div className="ds-note ds-push">
        <Label tone="muted">What a promise means</Label>
        Promises are checked every week over his last five games. Keep them and he is happy; break one and his morale drops hard, and he remembers it at his next contract.
      </div>
    </>
  );

  const termsBody = (
    <>
      <Row label="Yearly wage" note={t.wage < ask ? 'Below his ask: costs patience' : 'At his ask'}>
        <Stepper label="Yearly wage" value={money(t.wage)} sub={`he asks ${money(ask)}`} onDown={() => set({ wage: Math.max(s.under ? s.current : minimumDeal(s.club), t.wage - step) })} onUp={() => set({ wage: Math.min(MAX_CONTRACT, t.wage + step) })} canDown={t.wage > (s.under ? s.current : minimumDeal(s.club))} />
      </Row>
      <Row label="Years">
        <Stepper label="Years" value={t.years} sub={`to ${w.season + t.years}`} onDown={() => set({ years: t.years - 1 })} onUp={() => set({ years: t.years + 1 })} canDown={t.years > s.years[0]} canUp={t.years < s.years[1]} />
      </Row>
      <Row label="Signing bonus">
        <Stepper label="Signing bonus" value={money(t.bonus)} sub="paid this season" onDown={() => set({ bonus: Math.max(0, t.bonus - step) })} onUp={() => set({ bonus: t.bonus + step })} canDown={t.bonus > 0} />
      </Row>
      <Row label="Yearly raise">
        <Stepper label="Yearly raise" value={pct(t.raise)} onDown={() => set({ raise: Math.max(0, Math.round((t.raise - 0.01) * 100) / 100) })} onUp={() => set({ raise: Math.min(TALKS.raiseMax, Math.round((t.raise + 0.01) * 100) / 100) })} canDown={t.raise > 0} canUp={t.raise < TALKS.raiseMax} />
      </Row>
      <div className="ds-row ds-trow-head">
        <Label tone="muted">Bonuses &amp; clauses</Label>
        <span className="ds-grow" />
        <Button icon={Plus} onClick={() => set({ playoff: step })} disabled={t.playoff > 0}>
          Add bonus
        </Button>
        {!s.budget && (
          <Button icon={Plus} onClick={() => set({ option: 'team' })} disabled={!!t.option}>
            Add clause
          </Button>
        )}
      </div>
      {t.playoff > 0 && (
        <Row label="Playoff bonus">
          <Stepper label="Playoff bonus" value={money(t.playoff)} sub="if you reach the playoffs" onDown={() => set({ playoff: Math.max(0, t.playoff - step) })} onUp={() => set({ playoff: t.playoff + step })} />
        </Row>
      )}
      {s.budget && (
        <Row label="Release clause" locked={s.clauseLocked} note={s.asksClause ? (s.clauseLocked ? 'He insists on one' : 'Lower than he asks raises his demand') : 'What another club pays to sign him'}>
          <Stepper
            label="Release clause"
            value={money(t.release)}
            sub={s.asksClause ? `he asks ${money(s.clauseAsk)}` : undefined}
            onDown={() => set({ release: Math.max(0, t.release - tidy(TALKS.clauseStep * s.p.demand)) })}
            onUp={() => set({ release: t.release + tidy(TALKS.clauseStep * s.p.demand) })}
            canDown={!s.clauseLocked && t.release > 0}
            canUp={!s.clauseLocked}
          />
        </Row>
      )}
      {!s.budget && t.option && (
        <Row label="Option on the last year" note={t.option === 'team' ? 'Yours to decide before the offseason; counts half for him' : 'His to decide; worth a little more to him'}>
          <Dropdown label="Option" value={t.option} options={[{ id: 'team', label: 'Team option' }, { id: 'player', label: 'Player option' }, { id: 'none', label: 'No option' }]} onChange={(x) => set({ option: x === 'none' ? null : (x as 'team' | 'player') })} />
        </Row>
      )}
      {reply && (
        <div className={`ds-answer ds-push ${reply.kind === 'yes' ? 'good' : reply.kind === 'counter' ? 'warn' : 'bad'}`}>
          <Label tone="muted">His likely answer</Label>
          <span>{reply.line}</span>
          {reply.counter && reply.kind === 'counter' && (
            <span className="ds-row wrap">
              <Button kind="text" onClick={() => set({ wage: reply.counter!.wage })}>
                Offer {money(reply.counter.wage)}
              </Button>
              <Button kind="text" onClick={() => set({ bonus: reply.counter!.bonus })}>
                Bonus {money(reply.counter.bonus)}
              </Button>
            </span>
          )}
        </div>
      )}
    </>
  );

  const footer = done ? (
    <>
      <span className="ds-grow" />
      <Button kind="primary" onClick={onEnd}>
        Done
      </Button>
    </>
  ) : stage === 'report' ? (
    <>
      <span className="ds-muted ds-grow">The assistant's view of him.</span>
      <Button
        onClick={() => {
          onWorld(leaveTalks(w, id));
          onEnd();
        }}
      >
        Walk away
      </Button>
    </>
  ) : (
    <>
      <Button
        icon={RotateCcw}
        aria-label={stage === 'promises' ? 'Reset the promises' : 'Undo changes since your last proposal'}
        title={stage === 'promises' ? 'Reset the promises' : 'Undo changes since your last proposal'}
        disabled={stage === 'promises' ? agreed === null : terms === null}
        onClick={() => (stage === 'promises' ? setAgreed(null) : setTerms(null))}
      />
      {stage === 'promises' ? (
        <span className="ds-muted ds-grow">
          {starterRole ? 'Starters' : ROLE_NAME[a.role]} promised <b className="ds-text">{promised}{starterRole ? ' of 5' : ''}</b>
        </span>
      ) : (
        <span className="ds-muted ds-grow">
          <span className="ds-nowrap">Room left <b className={r0.now - thisSeason < 0 ? 'ds-warn' : 'ds-text'}>{signed(r0.now - thisSeason)}</b></span> <span className="ds-nowrap">next yr {signed(r0.next - nextSeason)}</span>
        </span>
      )}
      <Button
        onClick={() => {
          onWorld(leaveTalks(w, id));
          onEnd();
        }}
      >
        Walk away
      </Button>
      {stage === 'promises' ? (
        <Button
          kind="primary"
          disabled={!n}
          onClick={() => {
            onWorld(agreePromises(w, id, a));
            setView(null);
            setTerms(null);
          }}
        >
          Agree promises
        </Button>
      ) : (
        <Button
          kind="primary"
          disabled={!reply || !!reply.blocked}
          title={reply?.blocked ? reply.line : undefined}
          onClick={() => {
            const r = propose(w, id, t);
            onWorld(r.w);
          }}
        >
          Propose terms
        </Button>
      )}
    </>
  );

  const tabs: { id: Stage; label: string; disabled?: boolean }[] = [
    { id: 'promises', label: '1 · Promises' },
    { id: 'terms', label: '2 · Contract terms', disabled: n?.stage !== 'terms' },
    ...(narrow ? [{ id: 'report' as Stage, label: 'Report' }] : []),
  ];
  const centre = (
    <Panel
      fill
      className="ds-talks-c"
      title={
        <Tabs
          label="Talks"
          tabs={tabs}
          value={stage}
          onChange={(x) => {
            if (x === 'promises' && n?.stage === 'terms') onWorld(backToPromises(w, id));
            setView(x === 'terms' || x === 'report' ? x : 'promises');
          }}
        />
      }
      aside={
        stage === 'terms' && !done ? (
          <Button kind="text" icon={Sparkles} onClick={() => setTerms(suggest(s, a, t))}>
            {narrow ? 'Suggest an offer' : 'Assistant: suggest an offer'}
          </Button>
        ) : undefined
      }
      footer={footer}
    >
      {stage === 'report' ? reportBody : done ? ended : !n ? <span className="ds-muted">{closed ? `He won't talk: ${closed}.` : 'Opening talks.'}</span> : stage === 'promises' ? promisesBody : stage === 'terms' ? termsBody : reportBody}
    </Panel>
  );

  return (
    <div className="ds-screen">
      <div className={`ds-grid talks ${narrow ? 'narrow' : ''}`}>
        {left}
        {centre}
        {!narrow && reportPanel}
      </div>
    </div>
  );
}

/** How many of each role your squad holds (him left out), his chosen one marked. */
function roleCountsOf(w: World, clubId: string, id: string): Record<Role, number> {
  const club = w.clubs.find((c) => c.id === clubId)!;
  const out: Record<Role, number> = { star: 0, starter: 0, sixth: 0, rotation: 0, bench: 0, prospect: 0 };
  for (const x of club.roster) if (x !== id) out[roleOf(w, w.players[x])]++;
  return out;
}

function RoleCounts({ w, club, id, chosen }: { w: World; club: string; id: string; chosen: Role }) {
  const counts = roleCountsOf(w, club, id);
  return (
    <table className="ds-tbl">
      <tbody>
        {ROLES.map((r) => (
          <tr key={r} className={r === chosen ? 'me' : ''}>
            <td>{ROLE_NAME[r]}</td>
            <td>{counts[r]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function LastSeason({ w, id }: { w: World; id: string }) {
  const l = lastLine(w, w.players[id]);
  if (!l) return null;
  const cells: [string, string][] = [
    ['PTS', l.pts.toFixed(1)],
    ['REB', l.reb.toFixed(1)],
    ['AST', l.ast.toFixed(1)],
    ['3P', l.tp === null ? '–' : `${Math.round(l.tp)}%`],
    ['FT', l.ft === null ? '–' : `${Math.round(l.ft)}%`],
  ];
  return (
    <>
      <Label>{l.season === w.season ? 'This season' : 'Last season'}</Label>
      <div className="ds-nums">
        {cells.map(([k, v]) => (
          <span key={k}>
            <b>{v}</b>
            <small className="ds-muted">{k}</small>
          </span>
        ))}
      </div>
    </>
  );
}

/** What was signed: the terms and the promises. */
function Agreement({ w, t, a, budget }: { w: World; t: Terms; a: Agreed; budget: boolean }) {
  const rows: [string, string][] = [
    ['Yearly wage', money(t.wage)],
    ['Years', `${t.years} (to ${w.season + t.years})`],
    ['Signing bonus', t.bonus ? money(t.bonus) : 'None'],
    ['Yearly raise', pct(t.raise)],
    ['Playoff bonus', t.playoff ? money(t.playoff) : 'None'],
    budget ? ['Release clause', t.release ? money(t.release) : 'None'] : ['Option', t.option === 'team' ? 'Team option' : t.option === 'player' ? 'Player option' : 'None'],
    ['Role', ROLE_NAME[a.role]],
    ['Position', POSITION_NAME[a.position]],
    ['Starts', a.start === 'next' ? 'Next season' : 'Immediately'],
    ['Minutes', a.minutes ? `About ${a.minutes} a game` : 'No promise'],
  ];
  return (
    <table className="ds-tbl">
      <tbody>
        {rows.map(([k, v]) => (
          <tr key={k}>
            <td>{k}</td>
            <td>{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}