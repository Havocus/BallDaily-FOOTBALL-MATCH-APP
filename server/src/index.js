import { timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import cors from 'cors';
import express from 'express';

import { config, describeConfig } from './config.js';
import { log } from './logger.js';
import { createMatchesRouter } from './routes/matches.js';
import { createLiveStore } from './store.js';

const app = express();
app.disable('x-powered-by');
if (config.trustProxy) app.set('trust proxy', config.trustProxy);

app.use(
  cors({
    origin: config.corsOrigins.includes('*') ? true : config.corsOrigins,
  }),
);

/**
 * The app loads its own bundle, Google Fonts and club crests from the feed's
 * media host, and talks to nothing else - so everything else can be denied.
 * `unsafe-inline` for styles is needed because the crest fallback sets its
 * colours through an inline style attribute.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: https:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "object-src 'none'",
].join('; ');

app.use((_req, res, next) => {
  res.set({
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Cross-Origin-Opener-Policy': 'same-origin',
  });
  next();
});

/**
 * A flood can no longer cost API quota - the store polls upstream on its own
 * clock and every response is served from its cache - but it can still cost
 * bandwidth, so cap what one address may ask for.
 *
 * shortcut: per-process, in memory. Behind several instances each gets its own
 * allowance; move to the platform's edge limiter or a shared store if you scale out.
 */
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 240;
const hits = new Map();

app.use('/api', (req, res, next) => {
  const now = Date.now();
  const caller = req.ip ?? 'unknown';
  const seen = hits.get(caller);

  if (!seen || now - seen.since > RATE_WINDOW_MS) {
    hits.set(caller, { since: now, count: 1 });
    // Sweep on the way through so the map cannot grow without bound.
    if (hits.size > 10_000) {
      hits.forEach((entry, key) => {
        if (now - entry.since > RATE_WINDOW_MS) hits.delete(key);
      });
    }
    next();
    return;
  }

  seen.count += 1;
  if (seen.count > RATE_MAX) {
    res.status(429).json({ error: 'Too many requests' });
    return;
  }
  next();
});

const store = createLiveStore();

/**
 * Compared in constant time: a plain `!==` returns as soon as two bytes differ,
 * which over enough tries tells a guesser how much of the token is right. The
 * length check is unavoidable - timingSafeEqual throws on mismatched lengths -
 * and leaking only the length is not worth anything.
 */
const adminTokenMatches = (sent) => {
  if (!config.adminToken || typeof sent !== 'string') return false;
  const offered = Buffer.from(sent);
  const expected = Buffer.from(config.adminToken);
  return offered.length === expected.length && timingSafeEqual(offered, expected);
};

/**
 * Public half: is the process up. The rest names the data source, its quota and
 * its errors, so it needs ADMIN_TOKEN - a public probe must not become a map of
 * how the board is fed.
 */
app.get('/api/health', (req, res) => {
  if (!adminTokenMatches(req.get('x-admin-token'))) {
    res.json({ ok: true });
    return;
  }
  const { meta } = store.snapshot();
  res.json({ ok: true, uptimeSec: Math.round(process.uptime()), ...meta });
});

app.use('/api', createMatchesRouter(store));

/**
 * Packaged mode. When the UI has been built, this one process serves it
 * alongside the API, so the desktop launcher needs a single port, no Vite and
 * no terminal. In development Vite serves the UI instead and this is skipped.
 */
const webDist = resolve(dirname(fileURLToPath(import.meta.url)), '../../web/dist');
const packaged = existsSync(join(webDist, 'index.html'));

if (packaged) {
  app.use(express.static(webDist));
  // Anything that is not an API call falls back to the SPA shell.
  app.get(/^(?!\/api(\/|$)).*/, (_req, res) => res.sendFile(join(webDist, 'index.html')));
}

// Flat message on purpose: echoing the path back maps the API for whoever probes it.
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((error, _req, res, _next) => {
  log.error('unhandled request error:', error?.stack ?? error);
  res.status(500).json({ error: 'Internal server error' });
});

const server = app.listen(config.port, config.host, () => {
  describeConfig();
  log.info(
    packaged
      ? `app ready on http://localhost:${config.port}`
      : `API listening on http://localhost:${config.port}/api (run the web workspace for the UI)`,
  );
});

const shutdown = (signal) => {
  log.info(`${signal} received - shutting down.`);
  store.stop();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5_000).unref();
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

/**
 * Node kills the process on an unhandled rejection. A restart would reset the
 * local spend counter, so a crash loop is also a way to overspend the API
 * quota - staying up and logging it is the safer failure here.
 */
process.on('unhandledRejection', (reason) => {
  log.error('unhandled rejection:', reason?.stack ?? reason);
});

/**
 * Desktop mode. The launcher opens a window and then gets out of the way, so
 * nothing is watching the browser - the page itself is the heartbeat. It polls
 * every 15s while open, so once that stops, the window is gone and so can we.
 */
if (config.exitWhenIdleMs > 0) {
  const watchdog = setInterval(() => {
    const idleFor = Date.now() - store.lastTouched();
    if (idleFor > config.exitWhenIdleMs) {
      log.info(`no client for ${Math.round(idleFor / 1000)}s - closing the app.`);
      clearInterval(watchdog);
      shutdown('idle');
    }
  }, 5_000);
  watchdog.unref();
  log.info(`will exit after ${Math.round(config.exitWhenIdleMs / 1000)}s with no client`);
}
