/**
 * Guards the public API's boundaries. These are the things that are invisible
 * when they break: a response that starts leaking operator detail again, a
 * health probe that answers everyone, an endpoint that spends API quota for an
 * anonymous caller.
 *
 * The server is spawned as a real process on the mock provider, so nothing here
 * touches the live feed or the quota.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { dirname, resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const PORT = 4399;
const BASE = `http://127.0.0.1:${PORT}/api`;
const TOKEN = 'test-token';

/** Everything that describes how the board is fed rather than what it shows. */
const OPERATOR_ONLY = [
  'provider',
  'quota',
  'budget',
  'refreshMs',
  'hiddenByLeagueFilter',
  'error',
  'degraded',
];

let child;

before(async () => {
  const entry = resolve(dirname(fileURLToPath(import.meta.url)), '../src/index.js');
  child = spawn(process.execPath, [entry], {
    env: {
      ...process.env,
      PORT: String(PORT),
      HOST: '127.0.0.1',
      DATA_PROVIDER: 'mock',
      ADMIN_TOKEN: TOKEN,
      MOCK_MATCHES: '5',
      LEAGUE_IDS: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  // The listen callback logs, so the first line of output means it is up.
  await Promise.race([
    once(child.stdout, 'data'),
    new Promise((_, reject) => setTimeout(() => reject(new Error('server did not start')), 15_000)),
  ]);
});

after(() => child?.kill());

describe('public response', () => {
  it('returns matches and leaks no operator detail', async () => {
    const response = await fetch(`${BASE}/matches/live`);
    assert.equal(response.status, 200);

    const { matches, meta } = await response.json();
    assert.ok(matches.length > 0, 'expected the mock feed to produce matches');

    for (const key of OPERATOR_ONLY) {
      assert.ok(!(key in meta), `meta must not expose "${key}"`);
    }
    assert.deepEqual(Object.keys(meta).sort(), [
      'ageMs',
      'count',
      'returned',
      'simulated',
      'stale',
      'updatedAt',
    ]);
  });

  it('never caches a live board', async () => {
    const response = await fetch(`${BASE}/matches/live`);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  });

  it('sends the hardening headers', async () => {
    const response = await fetch(`${BASE}/matches/live`);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('x-frame-options'), 'DENY');
    assert.match(response.headers.get('content-security-policy'), /default-src 'self'/);
    assert.equal(response.headers.get('x-powered-by'), null);
  });
});

describe('health', () => {
  it('tells an anonymous caller only that it is up', async () => {
    const body = await (await fetch(`${BASE}/health`)).json();
    assert.deepEqual(body, { ok: true });
  });

  it('ignores a wrong token', async () => {
    const body = await (await fetch(`${BASE}/health`, {
      headers: { 'x-admin-token': 'nope' },
    })).json();
    assert.deepEqual(body, { ok: true });
  });

  it('opens up for the admin token', async () => {
    const body = await (await fetch(`${BASE}/health`, {
      headers: { 'x-admin-token': TOKEN },
    })).json();
    assert.equal(body.provider, 'mock');
    assert.ok('budget' in body);
  });
});

describe('unknown ids and routes', () => {
  // The quota guarantee itself is structural: getMatch has no upstream path for
  // an id that is not on the board, so there is nothing left to spend. What is
  // worth pinning down is that an unknown id is a plain 404 and stays cheap.
  it('404s an unknown match id', async () => {
    const response = await fetch(`${BASE}/matches/does-not-exist`);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'No live match with that id' });
  });

  it('serves a known match id from the board', async () => {
    const { matches } = await (await fetch(`${BASE}/matches/live`)).json();
    const response = await fetch(`${BASE}/matches/${matches[0].id}`);
    assert.equal(response.status, 200);

    const { match } = await response.json();
    assert.equal(String(match.id), String(matches[0].id));
  });

  it('404s an unknown id on the detail route too', async () => {
    // The only on-demand upstream call in the app lives behind this route, so
    // an id that is not on the board must stop here rather than spend quota.
    const response = await fetch(`${BASE}/matches/does-not-exist/detail`);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'No live match with that id' });
  });

  it('does not echo the path it was probed with', async () => {
    const response = await fetch(`${BASE}/not/a/route`);
    assert.equal(response.status, 404);
    const body = await response.json();
    assert.deepEqual(body, { error: 'Not found' });
  });
});

describe('match analytics', () => {
  it('serves statistics and line-ups for a match on the board', async () => {
    const { matches } = await (await fetch(`${BASE}/matches/live`)).json();
    const { detail } = await (await fetch(`${BASE}/matches/${matches[0].id}/detail`)).json();

    const corners = detail.stats.find((row) => row.label === 'Corners');
    const fouls = detail.stats.find((row) => row.label === 'Fouls');
    assert.ok(corners, 'expected a corners row');
    assert.ok(fouls, 'expected a fouls row');
    // The bar is drawn from the numbers, so a "34%" style value has to arrive
    // parsed as well as printed.
    const possession = detail.stats.find((row) => row.label === 'Possession');
    assert.match(possession.home, /%$/);
    assert.equal(typeof possession.homeNum, 'number');
    assert.equal(possession.homeNum + possession.awayNum, 100);

    assert.equal(detail.lineups.home.startXI.length, 11);
    assert.ok(detail.lineups.away.formation, 'expected a formation');
    assert.match(detail.lineups.home.startXI[0].photo, /^https:\/\/media\.api-sports\.io\//);
  });
});

describe('rate limit', () => {
  it('cuts a caller off past the window cap', async () => {
    let limited = false;
    // The cap is 240/min and the tests above have already spent a few.
    for (let i = 0; i < 300 && !limited; i += 1) {
      const response = await fetch(`${BASE}/matches/live`);
      if (response.status === 429) limited = true;
      await response.arrayBuffer();
    }
    assert.ok(limited, 'expected a 429 before 300 requests');
  });
});
