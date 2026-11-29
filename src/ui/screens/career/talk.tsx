// Player chats and team meetings (slice L1 part 3; reference sheets "Chat" and "Meeting"; WORLD_SPEC
// §2.1). A chat: his situation on the left (morale, role and minutes, personality, contract,
// relationship), the talk on the right: his words (or yours), the answers grouped by tone with their
// likely effect, then his reply and what it did. A meeting: the squad's moods, the assistant's advice,
// the lines by tone, then every player's reaction. Built only from the design system.

import { MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { chatFor, canTalk, openChat, say, TONE_NAME, TOPIC_NAME, YOUR_TOPICS, type Said, type Topic, type Tone } from '../../../game/life/chats';
import { bandOf, BOND_NAME, bondOf, lifeOf, moraleView, personalityWords, roleOf } from '../../../game/life/life';
import { holdMeeting, MEETING_TONE_NAME, MEETING_TONES, meetingView, type MeetingTone, type Reaction } from '../../../game/life/meetings';
import { ROLE_NAME } from '../../../game/life/types';
import { money } from '../../../game/world/money';
import { clubById } from '../../../game/world/query';
import type { Morale, World } from '../../../game/world/types';
import { contractEndText } from '../../../game/season/contracts';
import { Advice, Button, Face, Kv, Label, Message, OptionCard, Panel, Person } from '../../system';
import { PlayerLink } from './links';
import { CareerPortrait, code3 } from './parts';

/** His situation: the chat's left column. */
function WhoPanel({ w, id }: { w: World; id: string }) {
  const wp = w.players[id];
  const life = lifeOf(wp);
  const role = roleOf(w, wp);
  const view = moraleView(w, wp);
  const [lo] = bandOf(w, wp, role);
  const k = wp.contract;
  return (
    <Panel>
      <div className="ds-who">
        <CareerPortrait w={w} wp={wp} size={56} />
        <div>
          <span className="ds-who-name ds-ellipsis">
            <PlayerLink id={id} />
          </span>
          <span className="ds-muted">
            {wp.p.position} · {w.season - wp.born} · {code3(wp.nationality)}
          </span>
        </div>
      </div>
      <Kv k="Morale">
        <Face m={wp.morale} word />
      </Kv>
      <Kv k="Role" note={view.minutes !== null ? `${view.minutes.toFixed(1)} min · wants ${lo}+` : `wants ${lo}+ min`}>
        {ROLE_NAME[role]}
      </Kv>
      <Kv k="Personality">{personalityWords(wp.personality)}</Kv>
      <Kv k="Contract">{k ? `${money(k.wage)} · ${contractEndText(w, k.years).split(' · ')[0]}` : 'None'}</Kv>
      <Kv k="Relationship">{BOND_NAME[bondOf(life.rel)]}</Kv>
    </Panel>
  );
}

const TONE_ORDER: Tone[] = ['calm', 'firm', 'promise'];

export function ChatScreen({ w, id, onSaid, onEnd }: { w: World; id: string; /** The world after he answered (saved by the caller). */ onSaid: (w: World) => void; onEnd: () => void }) {
  const wp = w.players[id];
  // The world as it was when the talk started: who asked, and the answers as they were offered.
  const [start] = useState(w);
  const asked = openChat(start, id);
  const [topic, setTopic] = useState<Topic | null>(asked ? asked.decision.topic : null);
  const [said, setSaid] = useState<(Said & { words: string }) | null>(null);
  if (!wp) return null;
  const closed = !asked && !said ? canTalk(w, wp) : null;
  const chat = topic ? chatFor(start, id, topic) : null;
  return (
    <div className="ds-screen">
      <div className="ds-grid side-main">
        <WhoPanel w={w} id={id} />
        <Panel
          title={chat ? TOPIC_NAME[chat.topic] : 'Talk to him'}
          aside={asked ? 'He asked to see you' : 'You asked to see him'}
          footer={
            <>
              <span className="ds-muted ds-grow">{said ? 'His morale shows it now and over the next weeks.' : 'Each answer shows its likely effect. Promises are checked every week and remembered.'}</span>
              {(!asked || said) && <Button onClick={onEnd}>{said ? 'Done' : 'End talk'}</Button>}
            </>
          }
        >
          {closed && <span className="ds-muted">{closed}.</span>}
          {!closed && !chat && (
            <>
              <Label tone="muted">What about?</Label>
              {YOUR_TOPICS.map((t) => (
                <OptionCard key={t} words={TOPIC_NAME[t]} effect={TOPIC_NOTE[t]} tone="muted" onClick={() => setTopic(t)} />
              ))}
            </>
          )}
          {!closed && chat && (
            <>
              <Message who={chat.his ? wp.p.name : 'You'} you={!chat.his}>
                {chat.opening}
              </Message>
              {!said &&
                TONE_ORDER.filter((t) => chat.answers.some((a) => a.tone === t)).map((t) => (
                  <div key={t} className="ds-stack" style={{ gap: 6 }}>
                    <Label tone="muted">{TONE_NAME[t]}</Label>
                    {chat.answers
                      .filter((a) => a.tone === t)
                      .map((a) => (
                        <OptionCard
                          key={a.id}
                          words={a.say}
                          effect={a.effect}
                          tone={a.mood}
                          onClick={() => {
                            const r = say(start, id, chat.topic, a.id);
                            setSaid({ ...r, words: a.say });
                            onSaid(r.w);
                          }}
                        />
                      ))}
                  </div>
                ))}
              {said && (
                <>
                  <Message who="You" you>
                    {said.words}
                  </Message>
                  <Message who={wp.p.name}>{said.reply}</Message>
                  <div className="ds-row">
                    <span className="ds-muted">Morale</span>
                    <Face m={said.before as Morale} word />
                    {said.after !== said.before && (
                      <>
                        <span className="ds-muted">now</span>
                        <Face m={said.after as Morale} word />
                      </>
                    )}
                    <span className={said.value >= 2.5 ? 'ds-good' : said.value <= -2.5 ? 'ds-bad' : 'ds-muted'}>{said.value >= 2.5 ? 'it went well' : said.value <= -2.5 ? 'it went badly' : 'little came of it'}</span>
                  </div>
                </>
              )}
            </>
          )}
        </Panel>
      </div>
    </div>
  );
}

const TOPIC_NOTE: Record<Topic, string> = {
  minutes: '',
  promise: '',
  leave: '',
  praise: 'Works when he plays well; rings hollow when he does not',
  criticise: 'Can wake him up, or feel unfair',
  role: 'Offer a bigger role (a promise) or a smaller one',
  encourage: 'Helps after a bad spell',
};

/** "Talk to him" on the Happiness tab: opens the chat, or says why not now. */
export function TalkButton({ w, id, onTalk }: { w: World; id: string; onTalk: () => void }) {
  const wp = w.players[id];
  const asked = !!openChat(w, id);
  const why = asked ? null : canTalk(w, wp);
  return (
    <div className="ds-stack" style={{ gap: 4 }}>
      <Button kind="primary" wide icon={MessageCircle} onClick={onTalk} disabled={!!why}>
        {asked ? 'He wants to talk: answer him' : 'Talk to him'}
      </Button>
      {why && <span className="ds-muted">{why}.</span>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Team meeting

export function MeetingScreen({ w, onHeld, onEnd }: { w: World; onHeld: (w: World) => void; onEnd: () => void }) {
  const [start] = useState(w);
  const [done, setDone] = useState<{ tone: MeetingTone; reactions: Reaction[] } | null>(null);
  const me = clubById(w, w.human!.club)!;
  const view = meetingView(start);
  return (
    <div className="ds-screen">
      <Panel title="The squad" aside={view.record}>
        <div className="ds-people">
          {me.roster.map((id) => (
            <Person key={id} m={w.players[id].morale}>
              {w.players[id].p.name.split(' ').slice(-1)[0]}
            </Person>
          ))}
        </div>
      </Panel>
      {!done && (
        <>
          <Advice icon={MessageCircle}>
            <b>Assistant:</b> {view.advice}
          </Advice>
          {view.closed ? (
            <Panel title="Team meeting" fill>
              <span className="ds-muted">{view.closed}.</span>
            </Panel>
          ) : (
            <div className="ds-grid cols-3">
              {MEETING_TONES.map((t) => (
                <Panel key={t} title={MEETING_TONE_NAME[t]}>
                  {view.lines[t].map((line) => (
                    <OptionCard
                      key={line}
                      card
                      words={line}
                      onClick={() => {
                        const r = holdMeeting(start, t);
                        setDone({ tone: t, reactions: r.reactions });
                        onHeld(r.w);
                      }}
                    />
                  ))}
                </Panel>
              ))}
            </div>
          )}
        </>
      )}
      {done && (
        <Panel title={`After the meeting · ${MEETING_TONE_NAME[done.tone]}`} aside="Each player's reaction" fill>
          <div className="ds-cols">
            {[0, 1].map((col) => (
              <div key={col} className="ds-stack" style={{ gap: 4 }}>
                {done.reactions
                  .filter((_, i) => i % 2 === col)
                  .map((r) => (
                    <div key={r.id} className="ds-row">
                      <Face m={r.after as Morale} />
                      <b className="ds-ellipsis" style={{ minWidth: 0 }}>
                        <PlayerLink id={r.id} />
                      </b>
                      <span className={r.value >= 2 ? 'ds-good' : r.value <= -2 ? 'ds-bad' : 'ds-muted'}>{r.line}</span>
                    </div>
                  ))}
              </div>
            ))}
          </div>
        </Panel>
      )}
      <div className="ds-row">
        <span className="ds-muted ds-grow">{done ? `Morale ${done.reactions.filter((r) => r.value >= 2).length} up, ${done.reactions.filter((r) => r.value <= -2).length} down. It counts for about three weeks.` : 'After the meeting each player reacts, and his morale shows it. You can hold one meeting a week.'}</span>
        <Button onClick={onEnd}>{done ? 'Done' : 'Not now'}</Button>
      </div>
    </div>
  );
}
