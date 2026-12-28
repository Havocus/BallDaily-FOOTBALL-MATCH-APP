import { useEffect, useRef, useState } from 'react';

import { API_BASE } from '../hooks/useLiveMatches.js';

import { MatchEvents } from './MatchEvents.jsx';
import { MinutePill } from './MinutePill.jsx';
import { TeamBadge } from './TeamBadge.jsx';

/**
 * One match, opened up: corners, fouls, possession, the line-ups with player
 * photos, and the timeline the card already shows.
 *
 * The analytics come from a second endpoint because the live board feed does
 * not carry them - the server spends one upstream request per fixture and
 * caches it, so this is the one screen in the app that costs quota to open.
 *
 * `match` keeps coming from the live board, so the score and the clock in the
 * header stay live while the window is open even though the stats below are a
 * snapshot taken when it was opened.
 */

const StatRow = ({ row }) => {
  const total = row.homeNum + row.awayNum;
  // Nothing recorded on either side: show the bar split evenly rather than
  // letting one team look dominant on two zeroes.
  const share = total > 0 ? row.homeNum / total : 0.5;

  return (
    <li className="stat">
      <span className="stat__n">{row.home}</span>
      <span className="stat__label">{row.label}</span>
      <span className="stat__n stat__n--away">{row.away}</span>
      <span className="stat__bar" style={{ '--h': share }} aria-hidden="true" />
    </li>
  );
};

const PlayerRow = ({ player }) => (
  <li className="plr">
    <TeamBadge team={{ name: player.name, logo: player.photo }} size="sm" />
    <span className="plr__num">{player.number ?? ''}</span>
    <span className="plr__name">{player.name}</span>
    {player.pos && <span className="plr__pos">{player.pos}</span>}
  </li>
);

const Lineup = ({ lineup, team }) => (
  <div className="xi">
    <div className="xi__head">
      <TeamBadge team={team} size="sm" />
      <span className="xi__team">{team.name}</span>
      {lineup.formation && <span className="xi__form">{lineup.formation}</span>}
    </div>

    <ul className="xi__list">
      {lineup.startXI.map((player) => (
        <PlayerRow player={player} key={player.id ?? player.name} />
      ))}
    </ul>

    {lineup.substitutes.length > 0 && (
      <>
        <h4 className="xi__sub">Substitutes</h4>
        <ul className="xi__list xi__list--bench">
          {lineup.substitutes.map((player) => (
            <PlayerRow player={player} key={player.id ?? player.name} />
          ))}
        </ul>
      </>
    )}

    {lineup.coach && <p className="xi__coach">Coach &middot; {lineup.coach.name}</p>}
  </div>
);

const Analytics = ({ phase, detail, match }) => {
  if (phase === 'loading') return <p className="sheet__note">Loading match analytics&hellip;</p>;
  if (phase === 'error') return <p className="sheet__note">Could not reach the server.</p>;
  if (!detail) return <p className="sheet__note">Analytics are not available right now.</p>;

  const { stats, lineups } = detail;
  if (!stats.length && !lineups.home && !lineups.away) {
    return <p className="sheet__note">This competition does not publish analytics.</p>;
  }

  return (
    <>
      {stats.length > 0 && (
        <section className="sheet__block">
          <h3 className="sheet__h">Statistics</h3>
          <ul className="stats">
            {stats.map((row) => (
              <StatRow row={row} key={row.label} />
            ))}
          </ul>
        </section>
      )}

      {(lineups.home || lineups.away) && (
        <section className="sheet__block">
          <h3 className="sheet__h">Line-ups</h3>
          <div className="xis">
            {lineups.home && <Lineup lineup={lineups.home} team={match.teams.home} />}
            {lineups.away && <Lineup lineup={lineups.away} team={match.teams.away} />}
          </div>
        </section>
      )}
    </>
  );
};

export const MatchDetail = ({ match, now, onClose }) => {
  const ref = useRef(null);
  const [state, setState] = useState({ phase: 'loading', detail: null });

  // <dialog> gives the focus trap, Esc and the backdrop for free; React only
  // has to open it, and `onClose` below catches every way it can be dismissed.
  useEffect(() => {
    // `showModal` throws on an already-open dialog, which is exactly what
    // StrictMode's double effect run would do in development.
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setState({ phase: 'loading', detail: null });

    fetch(`${API_BASE}/matches/${encodeURIComponent(match.id)}/detail`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
      .then((response) => {
        if (!response.ok) throw new Error(`Server responded ${response.status}`);
        return response.json();
      })
      .then((payload) => setState({ phase: 'ready', detail: payload.detail ?? null }))
      .catch((error) => {
        if (error.name !== 'AbortError') setState({ phase: 'error', detail: null });
      });

    return () => controller.abort();
  }, [match.id]);

  const { home, away } = match.teams;

  return (
    <dialog
      className="sheet"
      ref={ref}
      onClose={onClose}
      // A click that lands on the dialog element itself is a click on the
      // backdrop - the panel inside swallows its own.
      onClick={(event) => {
        if (event.target === ref.current) ref.current.close();
      }}
      aria-label={`${home.name} against ${away.name}`}
    >
      <div className="sheet__panel">
        <header className="sheet__head">
          <span className="sheet__comp">
            {match.league.name}
            <span className="sheet__where">{match.league.country}</span>
          </span>

          <button
            type="button"
            className="sheet__x"
            onClick={() => ref.current?.close()}
            aria-label="Close"
          >
            &times;
          </button>

          <div className="sheet__score">
            <span className="sheet__side">
              <TeamBadge team={home} size="lg" />
              <span className="sheet__team">{home.name}</span>
            </span>
            <span className="sheet__goals">
              {match.score.home}
              <span className="sheet__dash">&ndash;</span>
              {match.score.away}
            </span>
            <span className="sheet__side sheet__side--away">
              <TeamBadge team={away} size="lg" />
              <span className="sheet__team">{away.name}</span>
            </span>
          </div>

          <MinutePill match={match} now={now} />
        </header>

        <div className="sheet__body">
          <MatchEvents match={match} />
          <Analytics phase={state.phase} detail={state.detail} match={match} />
        </div>
      </div>
    </dialog>
  );
};
