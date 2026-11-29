// Dev only (?gallery): every design-system component on one page (slice L1 part 0), drawn from the
// same tokens as the reference sheet (design/reference-v1.html). Nothing scrolls.

import { Activity, MessageCircle, Smile, UserCheck } from 'lucide-react';
import { useState } from 'react';
import { Advice, AttrRow, Button, Chip, Dropdown, Face, Kv, Label, Message, OptionCard, Pager, Panel, Person, PromiseCard, ProsCons, Radar, Rating, StatusTile, Stars, Stepper, Tabs, TrendBars, type MoodStep } from '../system';

const MOODS: MoodStep[] = ['superb', 'good', 'okay', 'low', 'very low'];

export function Gallery() {
  const [tab, setTab] = useState<'a' | 'b' | 'c'>('a');
  const [wage, setWage] = useState(26);
  const [role, setRole] = useState<'star' | 'starter' | 'sixth'>('starter');
  const [page, setPage] = useState(0);
  return (
    <div className="ds-gallery">
      <div className="ds-screen">
        <Tabs
          label="Gallery tabs"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'a', label: 'Overview' },
            { id: 'b', label: 'Happiness' },
            { id: 'c', label: 'Report' },
          ]}
        />
        <div className="ds-grid">
          <Panel title="Ratings" aside="1–99 · vs Big League">
            <Label tone="muted">Rating bands</Label>
            <div className="ds-row">
              <Rating lo={34} />
              <Rating lo={48} />
              <Rating lo={61} />
              <Rating lo={77} />
              <Rating lo={91} />
              <Rating lo={64} hi={70} />
            </div>
            <Label tone="muted">Attribute rows</Label>
            <AttrRow label="3-Point" lo={88} />
            <AttrRow label="Rebounding" lo={38} />
            <AttrRow label="Passing (range)" lo={58} hi={66} />
            <AttrRow label="Professionalism" lo={16} max={20} />
            <Label tone="muted">Stars</Label>
            <div className="ds-row">
              <Stars n={3.5} kind="ability" />
              <Stars n={4} kind="potential" />
            </div>
            <Label tone="muted">Chips</Label>
            <div className="ds-row wrap">
              <Chip>Starter</Chip>
              <Chip>
                Known <b>across the league</b>
              </Chip>
            </div>
            <div className="ds-radar">
              <Radar label="Radar" axes={['PTS', 'REB', 'AST', 'STL', '3P%', 'FT%']} mine={[0.8, 0.4, 0.6, 0.5, 0.9, 0.85]} avg={[0.6, 0.5, 0.5, 0.5, 0.6, 0.65]} size={150} />
              <div className="ds-legend">
                <span>
                  <i /> Player
                </span>
                <span>
                  <i className="avg" /> League average
                </span>
              </div>
            </div>
          </Panel>
          <Panel title="Words and status" aside="Happiness">
            <Kv k="Relationship" note="Trusts you as a coach">
              <span className="ds-good">Close</span>
            </Kv>
            <Label tone="good">Positives</Label>
            <ProsCons
              items={[
                { text: 'Happy with his minutes as a starter', good: true },
                { text: 'Feels underpaid', good: false },
                { text: '12 Nov: praised his form. Went well', good: true, icon: MessageCircle },
              ]}
            />
            <PromiseCard state="kept" label="Promised role" what="Starter" note="Kept: he started 5 of the last 5" />
            <PromiseCard state="risk" label="Promised minutes" what="About 28 a game" note="At risk: 21.4 a game" />
            <TrendBars label="Last 4 weeks" values={[40, 55, 60, 72]} />
            <div className="ds-tiles" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <StatusTile icon={Activity} k="Fitness" tone="good">
                Fresh <small>94%</small>
              </StatusTile>
              <StatusTile icon={Smile} k="Morale" tone="warn">
                Low
              </StatusTile>
            </div>
          </Panel>
          <Panel title="Controls" aside="Talks and meetings" footer={<Pager label="Pages" page={page} pages={3} onPage={setPage} />}>
            <div className="ds-row wrap">
              <Button kind="primary" icon={MessageCircle}>
                Talk to him
              </Button>
              <Button>Secondary</Button>
              <Button kind="text" icon={UserCheck}>
                Text
              </Button>
            </div>
            <div className="ds-row wrap">
              <Stepper label="Wage" value={`$${(wage / 10).toFixed(1)}M`} sub="a year" onDown={() => setWage(wage - 1)} onUp={() => setWage(wage + 1)} canDown={wage > 10} />
              <Dropdown
                label="Role"
                value={role}
                onChange={setRole}
                options={[
                  { id: 'star', label: 'Star player' },
                  { id: 'starter', label: 'Starter' },
                  { id: 'sixth', label: 'Sixth man' },
                ]}
              />
            </div>
            <Message who="Andre Whitfield">"Coach, I didn't come here to sit."</Message>
            <OptionCard words={'"You\'re important to us."'} effect="He accepts, for now · a promise" tone="good" />
            <Advice icon={MessageCircle}>
              <b>Assistant:</b> "The group is confident. Keep it positive."
            </Advice>
            <div className="ds-people">
              {MOODS.map((m) => (
                <Person key={m} m={m}>
                  {m}
                </Person>
              ))}
            </div>
            <div className="ds-row wrap">
              {MOODS.map((m) => (
                <Face key={m} m={m} word />
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
