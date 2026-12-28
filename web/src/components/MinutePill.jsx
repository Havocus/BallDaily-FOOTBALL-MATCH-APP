import { matchClock } from '../lib/format.js';

/** The running clock, or the status when there is no clock to run. */
export const MinutePill = ({ match, now }) => {
  const clock = matchClock(match, now);
  const state = match.status.state;

  return (
    <span className={`clock clock--${state}`} title={clock.title}>
      {clock.pulsing && <span className="clock__dot" aria-hidden="true" />}
      <span className="clock__label">{clock.label}</span>
      <span className="sr-only">{`, ${match.status.long}`}</span>
    </span>
  );
};
