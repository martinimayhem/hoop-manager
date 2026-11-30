// The assistant's report (slice L1 part 2, reference sheet "Report"; WORLD_SPEC §2.3): the player
// page's Report tab, for any player. Your own players exactly; anyone else on your scouts' ranges, and
// the report says so. Built only from the design system.

import { shortDate } from '../../../game/season/calendar';
import { playOf } from '../../../game/season/play';
import { POSITION_PLURAL, rankAtPosition, reportOn, type Report, type Seen } from '../../../game/life/report';
import type { World, WorldPlayer } from '../../../game/world/types';
import { Label, Panel, ProsCons, Radar, Stars } from '../../system';
import { LinkedText, PlayerLink } from './links';
import { attrRange, isMine, mid, overallRange, playerStars, potentialRange } from './parts';

/** How your staff see a player: exactly if he is yours, else the scouts' ranges. */
export function seenBy(w: World, wp: WorldPlayer): Seen {
  return { overall: overallRange(w, wp), potential: potentialRange(w, wp), attr: (k) => attrRange(w, wp, k), exact: isMine(w, wp) };
}

const fmt = (axis: string, v: number) => (axis.endsWith('%') ? `${(v * 100).toFixed(0)}%` : v.toFixed(1));

export function Verdict({ r }: { r: Report }) {
  return (
    <>
      <div className="ds-sum">{r.verdict}</div>
      <div className="ds-starline">
        <span className="ds-muted">Ability</span>
        <Stars n={r.ability.stars} kind="ability" />
        <span className="ds-muted"><LinkedText text={r.ability.label} /></span>
        <span className="ds-muted">Potential</span>
        <Stars n={r.potential.stars} kind="potential" />
        <span className="ds-muted"><LinkedText text={r.potential.label} /></span>
      </div>
    </>
  );
}

function ProsAndCons({ r }: { r: Report }) {
  return (
    <div className="ds-cols">
      <div>
        <Label tone="good">Pros</Label>
        {r.pros.length ? <ProsCons items={r.pros.map((text) => ({ text, good: true }))} /> : <span className="ds-muted">Nothing that stands out.</span>}
      </div>
      <div>
        <Label tone="bad">Cons</Label>
        {r.cons.length ? <ProsCons items={r.cons.map((text) => ({ text, good: false }))} /> : <span className="ds-muted">No clear weakness.</span>}
      </div>
    </div>
  );
}

/** His rank among your first team at his position (him included if he is not yours). */
export function RankList({ w, wp, linkHim }: { w: World; wp: WorldPlayer; /** Off on his own page (a link to where you are). */ linkHim?: boolean }) {
  const rows = rankAtPosition(w, wp, (x) => mid(overallRange(w, x)));
  return (
    <div className="ds-rank">
      {rows.map((x, i) => (
        <div key={x.id} className={x.him ? 'me' : ''}>
          <span>{i + 1}</span>
          {x.him ? <b className="ds-ellipsis">{linkHim ? <PlayerLink id={x.id} /> : w.players[x.id].p.name}</b> : <span className="ds-ellipsis"><PlayerLink id={x.id} /></span>}
          <Stars n={playerStars(w, w.players[x.id]).ability} kind="ability" size={14} />
        </div>
      ))}
    </div>
  );
}

export function ReportTab({ w, wp }: { w: World; wp: WorldPlayer }) {
  const r = reportOn(w, wp, seenBy(w, wp));
  const p = playOf(w);
  const pos = POSITION_PLURAL[wp.p.position];
  return (
    <div className="ds-grid main-two">
      <Panel title="Assistant's report" aside={r.exact ? `Assistant · ${p.phase === 'before' ? 'preseason' : shortDate(w.season, Math.max(0, p.day))}` : 'Scout estimate: ranges, not exact'}>
        <Verdict r={r} />
        <ProsAndCons r={r} />
        {!r.exact && <span className="ds-muted ds-push">He is not your player: the report rests on your scouts' ranges (their middle). His stats are exact.</span>}
      </Panel>
      <Panel title="Per 36 minutes" aside={r.radar?.note ?? 'This season'}>
        {r.radar ? (
          <>
            <Radar
              axes={r.radar.axes}
              mine={r.radar.his}
              avg={r.radar.avg}
              size={120}
              values={r.radar.axes.map((a, i) => `${fmt(a, r.radar!.mine[i])}·${fmt(a, r.radar!.league[i])}`)}
              label={`Per 36 minutes against the average ${wp.p.position}: ${r.radar.axes.map((a, i) => `${a} ${fmt(a, r.radar!.mine[i])} against ${fmt(a, r.radar!.league[i])}`).join(', ')}`}
            />
            <div className="ds-legend">
              <span>
                <i />
                {wp.p.name} (first number)
              </span>
              <span>
                <i className="avg" />
                Average {wp.p.position} (second)
              </span>
            </div>
          </>
        ) : (
          <span className="ds-muted">Not enough minutes this season yet to compare.</span>
        )}
      </Panel>
      {w.human ? (
        <Panel title={`Your ${pos}`}>
          <RankList w={w} wp={wp} />
        </Panel>
      ) : (
        <span />
      )}
    </div>
  );
}
