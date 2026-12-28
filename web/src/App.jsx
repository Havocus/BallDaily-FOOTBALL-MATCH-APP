import { useEffect, useMemo, useState } from 'react';

import { Board, EmptyState, SkeletonBoard } from './components/Board.jsx';
import { FilterBar } from './components/FilterBar.jsx';
import { Header } from './components/Header.jsx';
import { MatchDetail } from './components/MatchDetail.jsx';
import { StatusBanner } from './components/StatusBanner.jsx';
import { useLiveMatches } from './hooks/useLiveMatches.js';

const CLOCK_TICK_MS = 10_000;

const searchMatch = (match, needle) =>
  [match.teams.home.name, match.teams.away.name, match.league.name, match.league.country]
    .join(' ')
    .toLowerCase()
    .includes(needle);

export default function App() {
  const { matches, meta, phase, error, refresh } = useLiveMatches();
  const [query, setQuery] = useState('');
  const [leagueId, setLeagueId] = useState(null);
  const [openId, setOpenId] = useState(null);

  // One timer for the whole board keeps every match clock moving, even if a
  // refresh is late.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
    return () => clearInterval(id);
  }, []);

  const searched = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? matches.filter((match) => searchMatch(match, needle)) : matches;
  }, [matches, query]);

  // Chip counts follow the search, so the numbers always add up on screen.
  const leagues = useMemo(() => {
    const byId = new Map();
    searched.forEach((match) => {
      const key = String(match.league.id);
      const existing = byId.get(key);
      if (existing) existing.count += 1;
      else byId.set(key, { ...match.league, count: 1 });
    });
    return [...byId.values()].sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name),
    );
  }, [searched]);

  const visible = useMemo(
    () => (leagueId ? searched.filter((match) => String(match.league.id) === leagueId) : searched),
    [searched, leagueId],
  );

  // The newest goal across the whole board, for the line under the header.
  // Ranked by match minute, which is the only ordering the feed gives us.
  const latestGoal = useMemo(() => {
    let best = null;
    matches.forEach((match) => {
      match.events.goals.forEach((goal) => {
        const at = (goal.minute ?? 0) + (goal.extra ?? 0);
        if (best && at <= best.at) return;
        // An own goal is credited to the other team.
        const flip = goal.side === 'home' ? 'away' : 'home';
        const scoringSide = goal.kind === 'own-goal' ? flip : goal.side;
        best = { ...goal, at, team: match.teams[scoringSide].name };
      });
    });
    return best;
  }, [matches]);

  // The open match is looked up on every poll rather than copied into state, so
  // its score and clock keep moving while the window is open.
  const openMatch = openId
    ? matches.find((match) => String(match.id) === String(openId)) ?? null
    : null;

  // Drop a league filter once that competition is no longer on the board.
  useEffect(() => {
    if (leagueId && !leagues.some((league) => String(league.id) === leagueId)) setLeagueId(null);
  }, [leagueId, leagues]);

  // Same for a match that has finished and left the board while it was open.
  useEffect(() => {
    if (openId && !matches.some((match) => String(match.id) === String(openId))) setOpenId(null);
  }, [openId, matches]);

  const clearFilters = () => {
    setQuery('');
    setLeagueId(null);
  };

  const isFiltered = Boolean(query.trim()) || leagueId !== null;
  const showSkeleton = phase === 'loading' && !matches.length;

  return (
    <div className="app">
      <Header
        liveCount={matches.length}
        query={query}
        onQueryChange={setQuery}
        meta={meta}
        onRefresh={refresh}
        busy={phase === 'loading'}
        latestGoal={latestGoal}
      />

      <main className="main">
        <StatusBanner meta={meta} error={error} phase={phase} />

        <FilterBar
          leagues={leagues}
          selected={leagueId}
          onSelect={setLeagueId}
          total={searched.length}
        />

        {showSkeleton ? (
          <SkeletonBoard />
        ) : visible.length ? (
          <Board matches={visible} now={now} onOpen={setOpenId} />
        ) : (
          <EmptyState filtered={isFiltered} onClear={clearFilters} />
        )}
      </main>

      {openMatch && (
        <MatchDetail match={openMatch} now={now} onClose={() => setOpenId(null)} />
      )}

      <footer className="foot">&copy; 2027 Konstantinos Dimitriadis</footer>
    </div>
  );
}
