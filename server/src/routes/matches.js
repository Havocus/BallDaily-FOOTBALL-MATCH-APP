import { Router } from 'express';

import { continentRank } from '../continents.js';

const toIdSet = (value) => {
  const ids = String(value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  return ids.length ? new Set(ids) : null;
};

const matchesQuery = (match, needle) => {
  const haystack = [
    match.teams.home.name,
    match.teams.away.name,
    match.league.name,
    match.league.country,
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(needle);
};

const applyFilters = (matches, query) => {
  const leagueIds = toIdSet(query.league);
  const country = String(query.country ?? '').trim().toLowerCase();
  const needle = String(query.q ?? '').trim().toLowerCase();

  return matches.filter((match) => {
    if (leagueIds && !leagueIds.has(String(match.league.id))) return false;
    if (country && match.league.country.toLowerCase() !== country) return false;
    if (needle && !matchesQuery(match, needle)) return false;
    return true;
  });
};

/** Continent, then country, then competition. The one place region order lives. */
const leagueOrder = (a, b) =>
  continentRank(a.continent) - continentRank(b.continent) ||
  a.country.localeCompare(b.country) ||
  a.name.localeCompare(b.name);

/**
 * The order a score board reads in. Clients group the list by continent while
 * preserving the order they received.
 */
const boardOrder = (a, b) =>
  leagueOrder(a.league, b.league) ||
  String(a.kickoff ?? '').localeCompare(String(b.kickoff ?? ''));

/**
 * What a reader is allowed to see. The provider name, the quota, the budget and
 * the upstream error text are operator detail: they describe how the board is
 * sourced, so they stay in /api/health and out of every public response.
 */
const publicMeta = (meta, returned) => ({
  updatedAt: meta.updatedAt,
  ageMs: meta.ageMs,
  count: meta.count,
  returned,
  simulated: meta.simulated,
  stale: Boolean(meta.error),
});

export const createMatchesRouter = (store) => {
  const router = Router();

  // Everything here is live data; none of it may be cached.
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/matches/live', async (req, res) => {
    await store.touch();

    const { matches, meta } = store.snapshot();
    const filtered = applyFilters(matches, req.query).sort(boardOrder);

    res.json({
      matches: filtered,
      meta: publicMeta(meta, filtered.length),
    });
  });

  /** Competitions currently in play, for the filter row. Costs nothing extra. */
  router.get('/leagues', async (_req, res) => {
    await store.touch();

    const { matches, meta } = store.snapshot();
    const byId = new Map();

    matches.forEach((match) => {
      const key = String(match.league.id);
      const existing = byId.get(key);
      if (existing) {
        existing.liveMatches += 1;
        return;
      }
      byId.set(key, { ...match.league, liveMatches: 1 });
    });

    const leagues = [...byId.values()].sort(leagueOrder);

    res.json({ leagues, meta: { updatedAt: meta.updatedAt, count: leagues.length } });
  });

  /**
   * Corners, fouls, possession and line-ups for one match. Served from the
   * store's own per-fixture cache; an id that is not on the board 404s without
   * ever reaching upstream.
   */
  router.get('/matches/:id/detail', async (req, res) => {
    const match = await store.getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'No live match with that id' });
      return;
    }
    res.json({ detail: await store.getMatchDetail(match.id) });
  });

  router.get('/matches/:id', async (req, res) => {
    const match = await store.getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'No live match with that id' });
      return;
    }
    res.json({ match });
  });

  return router;
};
