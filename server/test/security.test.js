/**
 * Hostile-input tests: what an unfriendly caller can get out of this server.
 *
 * Everything here is sent at a real server process over a real socket. The
 * suite is grouped by what is actually at stake if a check regresses:
 *
 *  - the API key, which is the one real secret in the project;
 *  - the files on disk beside the app, since the server also serves static ones;
 *  - the upstream quota, the only resource here that costs money to exhaust;
 *  - the response contract, which is what stops reflected input from executing.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { configuredKey, startServer } from './harness.js';

const PORT = 4398;
const TOKEN = 'security-test-token';

let server;
let apiKey;

before(async () => {
  apiKey = await configuredKey();
  server = await startServer({ port: PORT, ADMIN_TOKEN: TOKEN, MOCK_MATCHES: '4' });
});

after(() => server?.stop());

const get = (path, init) => fetch(`${server.origin}${path}`, init);

/** Every endpoint a stranger can reach without knowing anything. */
const PUBLIC_PATHS = [
  '/api/matches/live',
  '/api/leagues',
  '/api/health',
  '/api/matches/nope',
  '/not/a/route',
];

describe('secrets', () => {
  it('never puts the API key in a response', async () => {
    if (!apiKey) {
      // Nothing to leak on a checkout with no key configured.
      return;
    }

    for (const path of PUBLIC_PATHS) {
      const body = await (await get(path)).text();
      assert.ok(!body.includes(apiKey), `${path} leaked the API key`);
    }

    const { matches } = await (await get('/api/matches/live')).json();
    const detail = await (await get(`/api/matches/${matches[0].id}/detail`)).text();
    assert.ok(!detail.includes(apiKey), 'the detail route leaked the API key');
  });

  it('keeps operator detail out of the match analytics route', async () => {
    const { matches } = await (await get('/api/matches/live')).json();
    const payload = await (await get(`/api/matches/${matches[0].id}/detail`)).json();

    assert.deepEqual(Object.keys(payload), ['detail']);
    const text = JSON.stringify(payload);
    for (const word of ['quota', 'budget', 'remaining', 'api-football', 'provider']) {
      assert.ok(!text.includes(word), `the detail route exposed "${word}"`);
    }
  });

  it('does not hand an anonymous caller the admin half of /api/health', async () => {
    assert.deepEqual(await (await get('/api/health')).json(), { ok: true });
    // A wrong token must read exactly like no token at all - no hint that the
    // header is even looked at.
    const wrong = await (await get('/api/health', { headers: { 'x-admin-token': 'x' } })).json();
    assert.deepEqual(wrong, { ok: true });
  });
});

describe('path traversal', () => {
  // The server also serves web/dist, so the static handler is reachable. These
  // are the usual ways out of a document root; `server/.env` is what sits above
  // it and is worth stealing.
  const ESCAPES = [
    '/%2e%2e%2fserver%2f.env',
    '/%2e%2e%2f%2e%2e%2fserver%2f.env',
    '/..%2f..%2fserver%2f.env',
    '/..%5c..%5cserver%5c.env',
    '/assets%2f..%2f..%2f..%2fserver%2f.env',
    '/.env',
    '/server/.env',
    '/package.json',
    '/api/%2e%2e%2f%2e%2e%2fserver%2f.env',
  ];

  it('refuses every way out of the served directory', async () => {
    for (const path of ESCAPES) {
      const response = await get(path);
      const body = await response.text();

      // A 200 here is not a hit: anything that is not an API call falls through
      // to the SPA shell by design, so the test is what came back, not the code.
      assert.ok(!body.includes('API_FOOTBALL_KEY'), `${path} served the env file`);
      assert.ok(!body.includes('DAILY_REQUEST_BUDGET'), `${path} served the env file`);
      if (apiKey) assert.ok(!body.includes(apiKey), `${path} served the API key`);
      assert.ok(!body.includes('"workspaces"'), `${path} served package.json`);
      assert.ok(
        response.status >= 400 || body.includes('<div id="root">'),
        `${path} answered ${response.status} with something that is not the app shell`,
      );
    }
  });
});

describe('the upstream quota', () => {
  it('404s unknown ids on the route that can spend it', async () => {
    // The guarantee is structural - getMatchDetail looks the id up on the board
    // before it will call upstream - so what is worth pinning here is that a
    // sweep of invented ids never gets past the lookup.
    const ids = ['0', '-1', '99999999', 'abc', 'null', '%00', '1e9', '../1'];

    for (const id of ids) {
      const response = await get(`/api/matches/${id}/detail`);
      assert.ok(
        [400, 404].includes(response.status),
        `id ${id} answered ${response.status}, expected 400 or 404`,
      );
    }
  });

  it('reports no upstream spend after that sweep', async () => {
    const health = await (await get('/api/health', { headers: { 'x-admin-token': TOKEN } })).json();
    // The mock costs nothing, so this asserts the accounting itself stayed sane
    // rather than that the guard held - but a guard that broke open against a
    // paid provider would show up here as a non-zero count.
    assert.equal(health.budget.used, 0);
  });
});

describe('the response contract', () => {
  it('does not reflect script into any response', async () => {
    const payload = encodeURIComponent('<script>alert(1)</script>');
    const response = await get(`/api/matches/live?q=${payload}&country=${payload}`);
    const body = await response.text();

    assert.equal(response.status, 200);
    assert.ok(!body.includes('<script>'), 'the search term came back in the body');
    assert.match(response.headers.get('content-type'), /application\/json/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  });

  it('does not let a query parameter write a response header', async () => {
    const response = await get('/api/matches/live?q=a%0d%0aX-Injected:%20yes');
    assert.equal(response.headers.get('x-injected'), null);
  });

  it('never caches an endpoint that answers with live data', async () => {
    const { matches } = await (await get('/api/matches/live')).json();
    for (const path of ['/api/matches/live', '/api/leagues', `/api/matches/${matches[0].id}/detail`]) {
      const response = await get(path);
      assert.equal(response.headers.get('cache-control'), 'no-store', `${path} is cacheable`);
    }
  });

  it('answers a write verb the same way it answers a typo', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const response = await get('/api/matches/live', { method });
      assert.equal(response.status, 404, `${method} was accepted`);
      assert.deepEqual(await response.json(), { error: 'Not found' });
    }
  });

  it('shares the board with any origin but never with credentials', async () => {
    // CORS_ORIGIN defaults to '*'. That is safe only while nothing here is
    // authenticated per browser - the moment a cookie is honoured it is not.
    const response = await get('/api/matches/live', { headers: { Origin: 'https://evil.test' } });
    assert.equal(response.headers.get('access-control-allow-credentials'), null);
  });
});

describe('malformed input', () => {
  it('survives oversized and nonsense filters', async () => {
    const cases = [
      `/api/matches/live?q=${'a'.repeat(4000)}`,
      `/api/matches/live?league=${Array.from({ length: 400 }, (_, i) => i).join(',')}`,
      '/api/matches/live?league[__proto__][polluted]=1',
      '/api/matches/live?q[]=a&q[]=b',
      '/api/matches/live?country[nested][deep]=1',
      '/api/matches/live?league=%EF%BF%BD%00%1b',
    ];

    for (const path of cases) {
      const response = await get(path);
      assert.ok(response.status < 500, `${path} answered ${response.status}`);
      await response.arrayBuffer();
    }
  });

  it('still serves a clean board afterwards', async () => {
    // The real question behind the prototype-pollution case above: did any of
    // that leave a mark on the next caller?
    const response = await get('/api/matches/live');
    assert.equal(response.status, 200);

    const { matches, meta } = await response.json();
    assert.ok(matches.length > 0);
    assert.equal(meta.polluted, undefined);
    assert.ok(matches.every((match) => match.teams.home.name && match.teams.away.name));
  });
});

describe('flooding', () => {
  // Last, because it deliberately spends this process's whole rate allowance.
  it('cuts a caller off on the route that costs the most to serve', async () => {
    const { matches } = await (await get('/api/matches/live')).json();
    const path = `/api/matches/${matches[0].id}/detail`;

    let limited = false;
    for (let i = 0; i < 300 && !limited; i += 1) {
      const response = await get(path);
      if (response.status === 429) limited = true;
      await response.arrayBuffer();
    }

    assert.ok(limited, 'the analytics route is not behind the rate limiter');
  });
});
