import 'dotenv/config';

import { log } from './logger.js';

const toInt = (value, fallback) => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const toList = (value) =>
  String(value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

const dailyBudget = Math.max(0, toInt(process.env.DAILY_REQUEST_BUDGET, 100));
const apiKey = (process.env.API_FOOTBALL_KEY ?? '').trim();

let provider = (process.env.DATA_PROVIDER ?? 'api-football').trim().toLowerCase();
let providerFellBack = false;

if (provider === 'api-football' && !apiKey) {
  provider = 'mock';
  providerFellBack = true;
}

/**
 * Refresh interval. An explicit REFRESH_MS always wins. Otherwise we spread the
 * daily budget evenly across 24h so the quota cannot be burned by accident.
 */
const resolveRefreshMs = () => {
  const explicit = toInt(process.env.REFRESH_MS, 0);
  if (explicit > 0) return explicit;
  if (provider === 'mock') return 3_000;
  if (dailyBudget > 0) return Math.max(10_000, Math.ceil(86_400_000 / dailyBudget));
  return 60_000;
};

const refreshMs = resolveRefreshMs();

export const config = {
  port: toInt(process.env.PORT, 4000),
  host: process.env.HOST ?? '0.0.0.0',
  corsOrigins: toList(process.env.CORS_ORIGIN ?? '*'),
  provider,
  providerFellBack,
  refreshMs,
  // When nothing is live anywhere, polling at the normal rate just burns quota.
  quietRefreshMs: Math.max(refreshMs, toInt(process.env.QUIET_REFRESH_MS, 300_000)),
  idleStopMs: toInt(process.env.IDLE_STOP_MS, 120_000),
  // Opening a match costs one upstream request, so the same fixture is served
  // from cache for this long however many times it is opened.
  detailTtlMs: Math.max(15_000, toInt(process.env.DETAIL_TTL_MS, 60_000)),
  // Desktop mode: shut the process down once nothing is viewing it. 0 = never,
  // which is what you want for a normal server.
  exitWhenIdleMs: toInt(process.env.EXIT_WHEN_IDLE_MS, 0),
  upstreamTimeoutMs: toInt(process.env.UPSTREAM_TIMEOUT_MS, 12_000),
  // Unlocks the diagnostic half of /api/health. Empty = nobody gets it.
  adminToken: (process.env.ADMIN_TOKEN ?? '').trim(),
  // Set to 1 on any host that puts a proxy in front (Render, Fly, Railway,
  // Heroku, nginx). Without it every caller shares the proxy's address, so the
  // rate limit would throttle all of them as one.
  trustProxy: toInt(process.env.TRUST_PROXY, 0),
  dailyBudget,
  // Applies to every provider, so it is filtered once in the store rather than
  // inside a single adapter.
  leagueIds: toList(process.env.LEAGUE_IDS).map(Number).filter(Number.isFinite),
  apiFootball: {
    key: apiKey,
    // Tolerate a pasted URL ("https://v3.football.api-sports.io/") as well as a bare hostname.
    host: (process.env.API_FOOTBALL_HOST ?? 'v3.football.api-sports.io')
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/+$/, ''),
  },
  mock: {
    matches: Math.min(40, Math.max(1, toInt(process.env.MOCK_MATCHES, 10))),
  },
};

export const describeConfig = () => {
  if (config.providerFellBack) {
    log.warn('DATA_PROVIDER=api-football but API_FOOTBALL_KEY is empty - using the mock feed.');
    log.warn('Add your key to server/.env and restart to get real matches.');
  }
  log.info(
    `provider=${config.provider} refresh=${Math.round(config.refreshMs / 1000)}s ` +
      `quiet=${Math.round(config.quietRefreshMs / 1000)}s ` +
      `budget=${config.dailyBudget || 'unlimited'}/day idle-stop=${Math.round(config.idleStopMs / 1000)}s`,
  );
  if (config.provider === 'api-football' && !process.env.REFRESH_MS) {
    log.info(`refresh interval derived from DAILY_REQUEST_BUDGET=${config.dailyBudget}; set REFRESH_MS to override.`);
  }
};
