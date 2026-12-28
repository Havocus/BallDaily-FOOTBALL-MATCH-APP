import { config } from './config.js';
import { log } from './logger.js';
import { normalizeDetail, normalizeFixtures } from './normalize.js';
import { createProvider } from './providers/index.js';

const MAX_BACKOFF_MULTIPLIER = 8;

const utcDay = () => new Date().toISOString().slice(0, 10);

/**
 * Holds the current live board and keeps it fresh.
 *
 * Three things matter here:
 *  - One upstream poll serves every connected client, so 50 viewers cost the
 *    same as one.
 *  - Polling only runs while somebody is actually watching, and stops again
 *    after IDLE_STOP_MS of silence.
 *  - A daily budget counter makes overspending the API quota impossible; once
 *    it is gone we keep serving the last good board, flagged as degraded.
 */
export const createLiveStore = () => {
  const provider = createProvider();
  // LEAGUE_IDS, applied here so it holds for every provider including the mock.
  const wantedLeagues = config.leagueIds.length ? new Set(config.leagueIds) : null;
  // The mock costs nothing, so every quota check below is a no-op for it.
  const costPerCall = provider.costPerRefresh ?? 0;

  let matches = [];
  // How many live matches LEAGUE_IDS dropped, so an empty board can say why
  // instead of claiming nothing is being played.
  let hiddenByFilter = 0;
  let updatedAt = null;
  let lastError = null;
  let quota = null;
  let timer = null;
  let inFlight = null;
  let lastTouchedAt = Date.now();
  let failureStreak = 0;
  let spend = { day: utcDay(), used: 0 };
  // Per-fixture analytics, keyed by id: { at, detail }, plus the calls still
  // running - two people opening the same match must cost one request, not two.
  const details = new Map();
  const detailsInFlight = new Map();

  const rollDayOver = () => {
    const today = utcDay();
    if (spend.day === today) return;
    spend = { day: today, used: 0 };
    // The upstream allowance resets per UTC day as well. Keeping yesterday's
    // `dailyRemaining: 0` would make budgetRemaining() zero for ever, so the
    // board would stay frozen until the process was restarted by hand.
    quota = null;
  };

  /**
   * Whichever of the two limits is tighter.
   *
   * `spend.used` is a local count that restarts with the process, so on a day of
   * restarts it under-reports badly. The upstream header is the real figure, so
   * once we have seen it, it governs.
   */
  const budgetRemaining = () => {
    rollDayOver();
    const local = config.dailyBudget === 0 ? Infinity : Math.max(0, config.dailyBudget - spend.used);
    const upstream = Number.isFinite(quota?.dailyRemaining)
      ? Math.max(0, quota.dailyRemaining)
      : Infinity;
    return Math.min(local, upstream);
  };

  const canAfford = () => costPerCall === 0 || budgetRemaining() >= costPerCall;

  /** Counted before the call: a rejected or malformed one still spends quota. */
  const charge = () => {
    if (costPerCall === 0) return;
    rollDayOver();
    spend.used += costPerCall;
  };

  const currentDelay = () => {
    if (failureStreak) {
      return config.refreshMs * Math.min(2 ** failureStreak, MAX_BACKOFF_MULTIPLIER);
    }
    // Nothing kicked off anywhere: check back rarely rather than every cycle.
    // This is what keeps an idle tab from eating a day's quota overnight.
    if (updatedAt !== null && matches.length === 0) return config.quietRefreshMs;
    return config.refreshMs;
  };

  const refresh = async () => {
    if (inFlight) return inFlight;

    if (!canAfford()) {
      lastError = {
        kind: 'budget-exhausted',
        message: `Daily request budget of ${config.dailyBudget} is spent. Serving the last known board.`,
      };
      return null;
    }

    inFlight = (async () => {
      charge();

      try {
        const { fixtures, quota: upstreamQuota } = await provider.fetchLive();

        const observedAt = Date.now();
        const normalized = normalizeFixtures(fixtures, observedAt);
        matches = wantedLeagues
          ? normalized.filter((match) => wantedLeagues.has(match.league.id))
          : normalized;
        hiddenByFilter = normalized.length - matches.length;
        updatedAt = observedAt;
        quota = upstreamQuota ?? quota;
        lastError = null;

        if (failureStreak) {
          log.info(`recovered after ${failureStreak} failed refresh(es)`);
          failureStreak = 0;
        }
        return matches;
      } catch (error) {
        failureStreak += 1;
        lastError = {
          kind: error?.name === 'UpstreamError' ? 'upstream' : 'unexpected',
          message: error?.message ?? 'Unknown error',
          retryable: error?.retryable !== false,
        };
        log.error(`refresh failed (${failureStreak}):`, lastError.message);

        if (error?.retryable === false) {
          log.error('error is not retryable - stopping the poller until the next client request.');
          stop();
        }
        return null;
      } finally {
        inFlight = null;
      }
    })();

    return inFlight;
  };

  const tick = async () => {
    timer = null;

    const idleFor = Date.now() - lastTouchedAt;
    if (idleFor > config.idleStopMs) {
      log.info(`no clients for ${Math.round(idleFor / 1000)}s - pausing upstream polling.`);
      return;
    }

    await refresh();

    // A bad key or a malformed request will never fix itself on a timer, and
    // retrying it costs quota. Wait for a client request instead.
    if (lastError?.retryable === false) return;

    schedule();
  };

  const schedule = () => {
    if (timer) return;
    timer = setTimeout(tick, currentDelay());
    timer.unref?.();
  };

  const stop = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  /**
   * Called on every client request. Wakes the poller and, on a cold start,
   * resolves once there is something real to send back.
   */
  const touch = async () => {
    lastTouchedAt = Date.now();

    const isCold = updatedAt === null;
    // Measured against the *current* cadence, so a client request can never pull
    // us out of the quiet-period or failure backoff and spend quota early.
    const isStale = updatedAt !== null && Date.now() - updatedAt > currentDelay();

    if (isCold || isStale) await refresh();
    schedule();
  };

  const snapshot = () => {
    const remaining = budgetRemaining();

    return {
      matches,
      meta: {
        provider: provider.name,
        simulated: provider.name === 'mock',
        updatedAt: updatedAt === null ? null : new Date(updatedAt).toISOString(),
        ageMs: updatedAt === null ? null : Date.now() - updatedAt,
        refreshMs: config.refreshMs,
        count: matches.length,
        hiddenByLeagueFilter: hiddenByFilter,
        degraded: Boolean(lastError) && matches.length > 0,
        error: lastError,
        quota,
        budget: {
          limit: config.dailyBudget || null,
          used: spend.used,
          remaining: Number.isFinite(remaining) ? remaining : null,
        },
      },
    };
  };

  const findMatch = (id) => matches.find((match) => String(match.id) === String(id)) ?? null;

  /**
   * Match detail, served only from the board we already hold.
   *
   * This used to fall back to one upstream call for an unknown id. That made an
   * unauthenticated GET /api/matches/<anything> spend API quota, so 100 requests
   * to made-up ids emptied the whole day's allowance in seconds. Every live
   * match is already in `matches`, so the fallback bought nothing.
   */
  const getMatch = async (id) => {
    await touch();
    return findMatch(id);
  };

  /**
   * Corners, fouls, possession and line-ups for one fixture.
   *
   * This is the only path in the app that spends quota on demand, so it is
   * fenced three ways: the id must already be on the board (so an anonymous
   * caller cannot invent ids to drain the day), the answer is cached per
   * fixture for detailTtlMs however many people open it, and a spent budget
   * serves the last copy instead of calling upstream.
   *
   * Returns null when there is nothing to show; the caller cannot tell an empty
   * competition from a failure, which is deliberate - neither is the reader's
   * business, and both read the same on screen.
   */
  const getMatchDetail = async (id) => {
    const match = await getMatch(id);
    if (!match) return null;

    const key = String(match.id);
    const cached = details.get(key);
    if (cached && Date.now() - cached.at < config.detailTtlMs) return cached.detail;

    const running = detailsInFlight.get(key);
    if (running) return running;
    if (!canAfford()) return cached?.detail ?? null;

    const pending = (async () => {
      charge();
      try {
        const { fixtures, quota: upstreamQuota } = await provider.fetchFixture(match.id);
        quota = upstreamQuota ?? quota;
        const raw = fixtures[0];
        if (!raw) return cached?.detail ?? null;

        const detail = normalizeDetail(raw, match.teams.home.id);
        // Fixtures leave the board, so drop what the board no longer holds.
        if (details.size > 50) {
          details.forEach((_entry, existing) => {
            if (!findMatch(existing)) details.delete(existing);
          });
        }
        details.set(key, { at: Date.now(), detail });
        return detail;
      } catch (error) {
        log.error(`detail fetch failed for ${key}:`, error?.message ?? error);
        return cached?.detail ?? null;
      }
    })();

    detailsInFlight.set(key, pending);
    return pending.finally(() => detailsInFlight.delete(key));
  };

  return { touch, snapshot, getMatch, getMatchDetail, stop, lastTouched: () => lastTouchedAt };
};
