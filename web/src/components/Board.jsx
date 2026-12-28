import { groupByContinent, pluralize } from '../lib/format.js';

import { MatchCard } from './MatchCard.jsx';
import { TeamBadge } from './TeamBadge.jsx';

const CompetitionHead = ({ league, count }) => (
  <div className="comp__head">
    <TeamBadge team={{ name: league.name, logo: league.flag ?? league.logo }} size="sm" />
    <h3 className="comp__name">{league.name}</h3>
    <span className="comp__where">{league.country}</span>
    <span className="comp__count">{count}</span>
  </div>
);

export const SkeletonBoard = () => (
  <div className="skeleton" aria-busy="true" aria-label="Loading matches">
    {Array.from({ length: 8 }, (_, index) => (
      <div className="skeleton__row" key={index}>
        <span className="sk sk--clock" />
        <span className="sk sk--team" />
        <span className="sk sk--score" />
        <span className="sk sk--team" />
      </div>
    ))}
  </div>
);

export const EmptyState = ({ filtered, onClear }) => (
  <div className="empty">
    <svg className="empty__mark" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="22" />
      <path d="M32 14.4 44 23.2 39.4 37.6H24.6L20 23.2Z" />
      <path d="M10.2 29.4 20.4 35.4M53.8 29.4 43.6 35.4M23.2 52.6 27.4 44.6M40.8 52.6 36.6 44.6" />
    </svg>
    {filtered ? (
      <>
        <p className="empty__line">Nothing here matches what you are looking for.</p>
        <button type="button" className="btn" onClick={onClear}>
          Show every match
        </button>
      </>
    ) : (
      <p className="empty__line">No matches at this time.</p>
    )}
  </div>
);

export const Board = ({ matches, now, onOpen }) => (
  <div className="regions">
    {groupByContinent(matches).map(({ continent, count, leagues }) => (
      <section className="region" key={continent}>
        <div className="region__head">
          <h2 className="region__name">{continent}</h2>
          <span className="region__rule" aria-hidden="true" />
          <span className="region__count">{pluralize(count, 'match', 'matches')}</span>
        </div>

        <div className="region__grid">
          {leagues.map(({ league, matches: fixtures }) => (
            <section className="comp" key={league.id ?? league.name}>
              <CompetitionHead league={league} count={fixtures.length} />
              <div className="comp__list">
                {fixtures.map((match) => (
                  <MatchCard match={match} now={now} onOpen={onOpen} key={match.id} />
                ))}
              </div>
            </section>
          ))}
        </div>
      </section>
    ))}
  </div>
);
