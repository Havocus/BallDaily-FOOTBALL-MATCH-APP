import { minuteLabel } from '../lib/format.js';

const BallIcon = ({ own }) => (
  <svg className={`evi evi--ball${own ? ' evi--own' : ''}`} viewBox="0 0 16 16" aria-hidden="true">
    <circle cx="8" cy="8" r="6.4" />
    <path d="M8 3.8 10.3 5.5 9.4 8.2H6.6L5.7 5.5Z" className="evi__panel" />
    <path d="M2.4 7.5 4.7 8.8M13.6 7.5 11.3 8.8M6.5 13.2 7.3 10.7M9.5 13.2 8.7 10.7" />
  </svg>
);

const CardIcon = ({ kind }) => (
  <svg className="evi evi--card" viewBox="0 0 16 16" aria-hidden="true">
    {kind === 'second-yellow' ? (
      <>
        <rect x="2.2" y="2.4" width="7" height="10.2" rx="1" className="evi__yellow" />
        <rect x="6.8" y="3.4" width="7" height="10.2" rx="1" className="evi__red" />
      </>
    ) : (
      <rect
        x="4.5"
        y="2.4"
        width="7"
        height="11"
        rx="1"
        className={kind === 'red' ? 'evi__red' : 'evi__yellow'}
      />
    )}
  </svg>
);

const SubIcon = () => (
  <svg className="evi evi--sub" viewBox="0 0 16 16" aria-hidden="true">
    <path className="evi__in" d="M4.8 12.8V3.8M2.8 5.8 4.8 3.8 6.8 5.8" />
    <path className="evi__out" d="M11.2 3.2v9M9.2 10.2 11.2 12.2 13.2 10.2" />
  </svg>
);

// One entry per goal kind: the badge on the line and the wording in its tooltip.
const GOAL_KIND = {
  goal: { label: 'Goal' },
  penalty: { label: 'Penalty', tag: 'pen' },
  'own-goal': { label: 'Own goal', tag: 'og' },
};
const CARD_LABEL = { yellow: 'Yellow card', red: 'Red card', 'second-yellow': 'Second yellow' };

/**
 * Everything that happened to one side, in the order it happened.
 *
 * Goals, bookings and substitutions share one list rather than three labelled
 * sections: the icon already says which is which, and a single column of
 * minutes is what makes a long board quick to read.
 */
const timelineFor = (match, side) => {
  const { goals, cards, subs = [] } = match.events;
  const tag = (list, type) => list.filter((item) => item.side === side).map((item) => ({ ...item, type }));

  return [...tag(goals, 'goal'), ...tag(cards, 'card'), ...tag(subs, 'sub')].sort(
    (a, b) => (a.minute ?? 0) - (b.minute ?? 0) || (a.extra ?? 0) - (b.extra ?? 0),
  );
};

const EventLine = ({ event }) => {
  if (event.type === 'sub') {
    return (
      <li className="ev" title={event.playerOut ? `${event.playerIn} on for ${event.playerOut}` : `${event.playerIn} on`}>
        <SubIcon />
        <span className="ev__who">
          {event.playerIn}
          {event.playerOut && <span className="ev__off">{event.playerOut}</span>}
        </span>
        <span className="ev__min">{minuteLabel(event)}</span>
      </li>
    );
  }

  if (event.type === 'card') {
    return (
      <li className="ev" title={`${event.player} - ${CARD_LABEL[event.kind]}`}>
        <CardIcon kind={event.kind} />
        <span className="ev__who">{event.player}</span>
        <span className="ev__min">{minuteLabel(event)}</span>
      </li>
    );
  }

  const { label, tag } = GOAL_KIND[event.kind] ?? GOAL_KIND.goal;
  return (
    <li className="ev ev--goal" title={`${event.player} - ${label}`}>
      <BallIcon own={event.kind === 'own-goal'} />
      <span className="ev__who">
        {event.player}
        {tag && <span className="ev__tag">{tag}</span>}
      </span>
      <span className="ev__min">{minuteLabel(event)}</span>
    </li>
  );
};

export const MatchEvents = ({ match }) => {
  const home = timelineFor(match, 'home');
  const away = timelineFor(match, 'away');
  if (!home.length && !away.length) return null;

  return (
    <div className="timeline">
      <ul className="timeline__side">
        {home.map((event) => (
          <EventLine event={event} key={event.id} />
        ))}
      </ul>
      <ul className="timeline__side timeline__side--away">
        {away.map((event) => (
          <EventLine event={event} key={event.id} />
        ))}
      </ul>
    </div>
  );
};
