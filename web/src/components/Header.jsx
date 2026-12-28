import { minuteLabel, relativeAge } from '../lib/format.js';

const Mark = () => (
  <svg className="mark" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="9.2" />
    <path className="mark__panel" d="M12 8.4 15.42 10.89 14.12 14.91H9.88L8.58 10.89Z" />
    <path d="M12 8.4V2.8M15.42 10.89 20.75 9.16M14.12 14.91 17.41 19.44M9.88 14.91 6.59 19.44M8.58 10.89 3.25 9.16" />
  </svg>
);

/** The newest goal on the board - the one thing a score board exists to tell you. */
const LatestGoal = ({ goal }) => (
  <p className="latest">
    <svg className="latest__ball" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6.4" />
      <path d="M8 3.8 10.3 5.5 9.4 8.2H6.6L5.7 5.5Z" className="latest__panel" />
    </svg>
    <span className="latest__who">{goal.player}</span>
    <span className="latest__min">{minuteLabel(goal)}</span>
    <span className="latest__for">for {goal.team}</span>
  </p>
);

export const Header = ({ liveCount, query, onQueryChange, meta, onRefresh, busy, latestGoal }) => (
  <header className="bar">
    <div className="bar__row">
      <a className="brand" href="/">
        <Mark />
        <span className="brand__word">BALL DAILY</span>
      </a>

      <span className="tally">
        <span className="tally__dot" aria-hidden="true" />
        <span className="tally__n">{liveCount}</span>
        <span className="tally__word">in play</span>
      </span>

      <label className="find">
        <span className="sr-only">Search matches</span>
        <svg viewBox="0 0 16 16" aria-hidden="true" className="find__glass">
          <circle cx="7" cy="7" r="4.6" />
          <path d="M10.4 10.4 14 14" />
        </svg>
        <input
          type="search"
          value={query}
          placeholder="Find a team, league or country"
          onChange={(event) => onQueryChange(event.target.value)}
        />
        {query && (
          <button type="button" className="find__clear" onClick={() => onQueryChange('')}>
            <span className="sr-only">Clear the search</span>
            <span aria-hidden="true">&times;</span>
          </button>
        )}
      </label>

      <button
        type="button"
        className={`btn btn--ghost${busy ? ' is-busy' : ''}`}
        onClick={onRefresh}
        title={meta?.updatedAt ? `Updated ${relativeAge(meta.ageMs)}` : 'Refresh'}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true" className="btn__spin">
          <path d="M13.5 8a5.5 5.5 0 1 1-1.9-4.16" />
          <path d="M13.8 1.6v3.1h-3.1" />
        </svg>
        <span className="sr-only">Refresh now</span>
      </button>
    </div>

    {latestGoal && <LatestGoal goal={latestGoal} />}
  </header>
);
