import { useEffect, useRef, useState } from 'react';

import { matchProgress } from '../lib/format.js';

import { MatchEvents } from './MatchEvents.jsx';
import { MinutePill } from './MinutePill.jsx';
import { TeamBadge } from './TeamBadge.jsx';

const sentOff = (match, side) =>
  match.events.cards.filter(
    (card) => card.side === side && (card.kind === 'red' || card.kind === 'second-yellow'),
  ).length;

/**
 * Flags the row for a couple of seconds when the score changes.
 *
 * The ref starts at the score we first rendered, so mounting an already 2-1
 * match never flashes - only a goal arriving while you watch does.
 */
const useGoalFlash = (scoreKey) => {
  const previous = useRef(scoreKey);
  const [flashing, setFlashing] = useState(false);

  useEffect(() => {
    if (previous.current === scoreKey) return undefined;
    previous.current = scoreKey;
    setFlashing(true);
    const timer = setTimeout(() => setFlashing(false), 2400);
    return () => clearTimeout(timer);
  }, [scoreKey]);

  return flashing;
};

/** Home reads inward from the left, away outward to the right, score between. */
const Side = ({ match, side, leading }) => {
  const team = match.teams[side];
  const reds = sentOff(match, side);

  return (
    <div className={`side side--${side}${leading ? ' side--leading' : ''}`}>
      <span className="side__name" title={team.name}>
        {team.name}
      </span>
      {reds > 0 && (
        <span className="side__reds" aria-hidden="true">
          {reds > 1 && reds}
        </span>
      )}
      <TeamBadge team={team} />
    </div>
  );
};

export const MatchCard = ({ match, now, onOpen }) => {
  const { home, away } = match.score;
  const flashing = useGoalFlash(`${home}-${away}`);
  const progress = matchProgress(match, now);

  return (
    <article className={`match match--${match.status.state}${flashing ? ' match--goal' : ''}`}>
      {/* A transparent overlay rather than a wrapping <button>: the whole row
          opens the match page, and the dense grid inside keeps its markup. */}
      <button
        type="button"
        className="match__open"
        onClick={() => onOpen?.(match.id)}
        aria-label={`${match.teams.home.name} ${home}, ${match.teams.away.name} ${away} - open match analytics`}
      />

      <div className="match__line">
        <MinutePill match={match} now={now} />

        <Side match={match} side="home" leading={home > away} />

        <span
          className="score"
          aria-label={`${match.teams.home.name} ${home}, ${match.teams.away.name} ${away}`}
        >
          <span className="score__n">{home}</span>
          <span className="score__n">{away}</span>
        </span>

        <Side match={match} side="away" leading={away > home} />
      </div>

      {progress !== null && (
        <span className="match__rail" style={{ '--p': progress }} aria-hidden="true" />
      )}

      <MatchEvents match={match} />
    </article>
  );
};
