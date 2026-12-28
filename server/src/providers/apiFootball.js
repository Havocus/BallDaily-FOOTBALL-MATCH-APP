import { config } from '../config.js';
import { log } from '../logger.js';

export class UpstreamError extends Error {
  constructor(message, { status = 0, retryable = true } = {}) {
    super(message);
    this.name = 'UpstreamError';
    this.status = status;
    this.retryable = retryable;
  }
}

const usesRapidApi = (host) => host.toLowerCase().includes('rapidapi');

const authHeaders = (host, key) =>
  usesRapidApi(host)
    ? { 'x-rapidapi-key': key, 'x-rapidapi-host': host }
    : { 'x-apisports-key': key };

/** API-Football answers with HTTP 200 and a populated `errors` field on failure. */
const extractUpstreamErrors = (payload) => {
  const errors = payload?.errors;
  if (!errors) return [];
  if (Array.isArray(errors)) return errors.map(String).filter(Boolean);
  if (typeof errors === 'object') {
    return Object.entries(errors).map(([field, message]) => `${field}: ${message}`);
  }
  return [String(errors)];
};

const fixturesOf = (payload) => (Array.isArray(payload?.response) ? payload.response : []);

const readQuota = (headers) => {
  const toNumber = (value) => {
    const parsed = Number.parseInt(value ?? '', 10);
    return Number.isFinite(parsed) ? parsed : null;
  };
  return {
    dailyLimit: toNumber(headers.get('x-ratelimit-requests-limit')),
    dailyRemaining: toNumber(headers.get('x-ratelimit-requests-remaining')),
    minuteRemaining: toNumber(headers.get('x-ratelimit-remaining')),
  };
};

export const createApiFootballProvider = () => {
  const { key, host } = config.apiFootball;
  // Direct api-sports hosts carry the version in the subdomain (v3.football.api-sports.io);
  // only RapidAPI puts it in the path.
  const baseUrl = usesRapidApi(host) ? `https://${host}/v3` : `https://${host}`;

  let lastQuota = null;

  const request = async (path, params = {}) => {
    const url = new URL(baseUrl + path);
    Object.entries(params).forEach(([name, value]) => url.searchParams.set(name, String(value)));

    let response;
    try {
      response = await fetch(url, {
        headers: { ...authHeaders(host, key), Accept: 'application/json' },
        signal: AbortSignal.timeout(config.upstreamTimeoutMs),
      });
    } catch (error) {
      const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
      throw new UpstreamError(timedOut ? 'Upstream request timed out' : `Network error: ${error.message}`);
    }

    lastQuota = readQuota(response.headers);

    if (response.status === 429) {
      throw new UpstreamError('Rate limited by API-Football', { status: 429 });
    }
    if (response.status === 401 || response.status === 403) {
      throw new UpstreamError('API-Football rejected the key (401/403)', {
        status: response.status,
        retryable: false,
      });
    }
    if (!response.ok) {
      throw new UpstreamError(`API-Football responded ${response.status}`, { status: response.status });
    }

    const payload = await response.json().catch(() => null);
    if (!payload) throw new UpstreamError('Could not parse the API-Football response');

    const errors = extractUpstreamErrors(payload);
    if (errors.length) {
      const text = errors.join('; ');
      // A bad key or an exhausted plan will not fix itself on the next tick.
      const fatal = /token|key|subscription|plan|account/i.test(text);
      throw new UpstreamError(`API-Football: ${text}`, { retryable: !fatal });
    }

    return payload;
  };

  return {
    name: 'api-football',
    costPerRefresh: 1,

    /** Every live fixture worldwide, events included. */
    async fetchLive() {
      // Always `all`: the `live` parameter rejects a single id outright ("does
      // not match [id-id-id...] or string: all"). LEAGUE_IDS is applied in the
      // store, which costs nothing extra - it is one request either way.
      const fixtures = fixturesOf(await request('/fixtures', { live: 'all' }));

      if (fixtures.length && !fixtures.some((fixture) => Array.isArray(fixture.events))) {
        log.warn('Live fixtures came back without an events array - scorers and cards will be empty.');
      }

      return { fixtures, quota: lastQuota };
    },

    /** Full detail for one fixture, used when the list feed lacks events. */
    async fetchFixture(id) {
      return { fixtures: fixturesOf(await request('/fixtures', { id })), quota: lastQuota };
    },
  };
};
