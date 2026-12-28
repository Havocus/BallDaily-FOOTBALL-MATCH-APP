import { useCallback, useEffect, useRef, useState } from 'react';

export const API_BASE = import.meta.env.VITE_API_BASE ?? '/api';
const DEFAULT_INTERVAL = 15_000;
const MAX_BACKOFF = 60_000;

/**
 * Polls the live board.
 *
 * Polling is cheap because the server answers from its own cache, so the
 * interval here controls how fresh the screen feels rather than how much API
 * quota gets spent. Two details worth knowing:
 *  - while the tab is hidden we stop entirely, which also lets the server put
 *    its upstream poller to sleep;
 *  - failures back off, so a dropped connection does not hammer the API.
 */
export const useLiveMatches = ({ intervalMs = DEFAULT_INTERVAL } = {}) => {
  const [state, setState] = useState({
    matches: [],
    meta: null,
    phase: 'loading', // loading | ready | error
    error: null,
    fetchedAt: null,
  });

  const timerRef = useRef(null);
  const abortRef = useRef(null);
  const failuresRef = useRef(0);
  const aliveRef = useRef(true);

  const load = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch(`${API_BASE}/matches/live`, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });

      if (!response.ok) throw new Error(`Server responded ${response.status}`);

      const payload = await response.json();
      if (!aliveRef.current) return;

      const list = Array.isArray(payload.matches) ? payload.matches : [];
      // Each match carries `observedAt` from the server's clock, and the match
      // clock advances by comparing it against the viewer's. A phone whose clock
      // is a few minutes out would read every minute on the board wrong, so
      // restate the stamp in this browser's own time. `ageMs` is a duration
      // measured entirely on the server, so it carries no skew.
      const observedAt = Date.now() - (payload.meta?.ageMs ?? 0);

      failuresRef.current = 0;
      setState({
        matches: list.map((match) => ({ ...match, observedAt })),
        meta: payload.meta ?? null,
        phase: 'ready',
        error: null,
        fetchedAt: Date.now(),
      });
    } catch (error) {
      if (error.name === 'AbortError' || !aliveRef.current) return;

      failuresRef.current += 1;
      setState((previous) => ({
        ...previous,
        // Keep showing the last good board rather than blanking the screen.
        phase: previous.matches.length ? 'ready' : 'error',
        error: error.message ?? 'Could not reach the server',
      }));
    }
  }, []);

  useEffect(() => {
    aliveRef.current = true;

    const clear = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
    };

    const schedule = () => {
      clear();
      const backoff = Math.min(intervalMs * 2 ** failuresRef.current, MAX_BACKOFF);
      const delay = failuresRef.current ? backoff : intervalMs;
      timerRef.current = setTimeout(run, delay);
    };

    const run = async () => {
      if (document.visibilityState === 'hidden') {
        clear();
        return;
      }
      await load();
      if (aliveRef.current) schedule();
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') run();
      else clear();
    };

    run();
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      aliveRef.current = false;
      clear();
      abortRef.current?.abort();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [intervalMs, load]);

  const refresh = useCallback(() => {
    failuresRef.current = 0;
    return load();
  }, [load]);

  return { ...state, refresh };
};
