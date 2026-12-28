# LiveMatches

A live football score board for matches anywhere in the world. Every card shows
the two club crests, the score, the running clock, who scored, and every yellow
and red card with the player's name. The board is grouped by continent and then
by competition, so you can read one region at a time.

- **Server** — Node + Express, one provider-agnostic API.
- **Web** — React + plain JavaScript, built with Vite. No UI framework, no CSS
  library; mobile-first so the layout already works on a phone.

---

## Quick start

```bash
npm install          # installs both workspaces
npm run dev          # Express on :4000 + Vite on :5173
```

Open <http://localhost:5173>.

With no API key configured the server runs a **simulated feed** so you can work
on the UI immediately — matches kick off, the clock runs, goals and bookings
appear. A banner in the app tells you the data is simulated.

## Run it as a desktop app

One-time setup:

```powershell
npm install
npm run build
npm run install-shortcut
```

That puts **BALL DAILY** on your Desktop and in the Start menu, with the app
icon. Double-click it — no terminal, no `npm run dev`.

What happens when you click it:

1. `scripts/launch.ps1` starts the API, which in packaged mode also serves the
   built UI, so it is **one process on one port**. Vite is not involved.
2. It opens the app in a chromeless browser window (`--app`, so no address bar
   or tabs), using Edge or Chrome, whichever it finds.
3. The launcher then exits. It does **not** babysit the browser: Chromium hands
   the window to a second process and the one we spawn dies immediately, so
   waiting on that PID would kill the server seconds after start.
4. The open page polls every 15s, and that is the heartbeat. Close the window
   and the server shuts itself down about two minutes later
   (`EXIT_WHEN_IDLE_MS`). Nothing is left running.

If it does not start, the launcher writes to
`%LOCALAPPDATA%\LiveMatches\launch.log`, and the server's own output lands in
`server.out.log` and `server.err.log` beside it.

After changing the UI, run `npm run build` again — the app serves `web/dist`,
not your source.

## Install it on a phone

The board is a progressive web app, so a phone can keep it on the home screen
with its own icon and open it without browser chrome. Start the server, find
your PC's LAN address, and open `http://<your-ip>:4000` on the phone.

- **iPhone / iPad:** Share → Add to Home Screen. This works over plain `http`
  on your network, and uses `apple-touch-icon.png`.
- **Android:** a full install (its own window, in the app drawer) needs the
  page served over **https**, which a LAN `http://192.168.x.x` address is not.
  Over plain http Chrome only offers a bookmark shortcut that opens in the
  browser. Put the server behind https — a tunnel such as Cloudflare Tunnel or
  ngrok is the quickest way — and the proper install appears.

`sw.js` is a service worker that caches **nothing** on purpose. It exists
because browsers will not offer to install a site without one; a score board
that served yesterday's goals from disk would be worse than one that admits it
is offline.

### Changing the icon

`assets/icon.png` is the single source. Everything else is generated from it:

| File | Used by |
| --- | --- |
| `assets/icon.ico` | the Windows desktop shortcut (6 sizes in one file) |
| `web/public/icon-192.png`, `icon-512.png` | the web app manifest |
| `web/public/apple-touch-icon.png` | iOS home screen |

Replace `assets/icon.png`, then regenerate the four with any image tool, or
ask Claude to redo the conversion.

### Switching to real matches

1. Get a key from [dashboard.api-football.com](https://dashboard.api-football.com)
   (direct) or from the API-Football listing on RapidAPI.
2. Open `server/.env` and set:

   ```ini
   API_FOOTBALL_KEY=your_key_here

   # direct:
   API_FOOTBALL_HOST=v3.football.api-sports.io
   # or via RapidAPI:
   # API_FOOTBALL_HOST=api-football-v1.p.rapidapi.com
   ```

3. Restart. The correct auth header is chosen from the host automatically.

---

## About the API quota

The free API-Football plan allows **100 requests per day**, which is easy to
burn through by accident. Three things in the server prevent that:

| Mechanism | Effect |
| --- | --- |
| One shared poll | The server polls upstream once and serves every connected client from that result. 50 viewers cost the same as one. |
| Idle shutdown | Polling stops after `IDLE_STOP_MS` (default 2 min) with no client requests, and restarts on the next one. Nobody watching means nothing spent. |
| Daily budget | `DAILY_REQUEST_BUDGET` caps upstream calls per UTC day. When `REFRESH_MS` is left empty the refresh interval is *derived* from the budget, so overspending is impossible. |

With the default `DAILY_REQUEST_BUDGET=100` that works out to a refresh roughly
every 14 minutes — honest for a free plan, but not what you want when watching a
match. Options:

```ini
# Pro plan (7500/day) - refresh about every 12 seconds
DAILY_REQUEST_BUDGET=7500

# Or pin the interval yourself and accept the arithmetic
REFRESH_MS=20000
DAILY_REQUEST_BUDGET=0
```

Once the budget is spent the server keeps serving the last board it received and
flags it as degraded; the UI shows a banner rather than going blank. The browser
keeps polling the server every 15 seconds either way, because those requests hit
the server's own cache and cost nothing upstream.

> The match clock keeps moving between refreshes. Each match carries an
> `observedAt` stamp, and the client advances the minute locally from it — so a
> long refresh interval makes goals late, but never freezes the timer.

### Making 100 a day last

What actually spends quota is one thing only: the server's upstream poll. The
browser polling every 15s is free, because it hits the server's own cache.
So the levers, in order of how much they save:

1. **Develop against the mock.** `DATA_PROVIDER=mock` costs nothing and still
   produces goals, cards and substitutions. Switch to `api-football` when you
   actually want to watch football. This is the single biggest saving.
2. **Close the tab when you stop watching.** Polling halts after `IDLE_STOP_MS`
   of no client requests, and a hidden tab stops polling immediately — but a
   visible tab you have stopped looking at keeps spending.
3. **Let the quiet backoff work.** With nothing live anywhere, the server drops
   to `QUIET_REFRESH_MS` (5 min) instead of the normal rate, so an idle board
   overnight costs a handful of requests rather than thousands.
4. **Pick a refresh you can afford.** `REFRESH_MS=30000` buys ~50 minutes of
   watching a day; `60000` buys ~100 minutes with goals up to a minute late.
   Leave `REFRESH_MS` empty to spread the budget evenly over 24h instead.

Two things do **not** help: `LEAGUE_IDS` (the same single request either way)
and the browser's own poll interval (free).

Failed and malformed calls are counted too, because API-Football charges for
them. And once the upstream `x-ratelimit-requests-remaining` header has been
seen, it overrides the local counter — which matters because the local one
resets whenever the server restarts.

---

## Layout

```
server/
  src/
    index.js              Express app, routes, graceful shutdown
    config.js             env parsing, provider resolution, derived refresh rate
    store.js              shared cache, lazy poller, daily budget, backoff
    normalize.js          raw fixtures -> the flat shape the UI renders
    continents.js         country -> continent, plus the region sort order
    routes/matches.js     /matches/live, /matches/:id, /leagues
    providers/
      apiFootball.js      the real feed
      mock.js             simulated feed, same raw shape
      index.js            picks one from config

web/
  src/
    App.jsx               state, filtering, the single board clock
    hooks/useLiveMatches  polling, backoff, pauses on a hidden tab
    lib/format.js         clock, crest monograms, continent grouping - all pure
    components/           Header, FilterBar, Board, MatchCard, MatchEvents, ...
    styles/index.css      design tokens + all styling
```

Both providers emit **raw API-Football shaped** fixtures and go through the same
`normalize.js`. The mock therefore exercises the production code path, and
adding a third provider means writing one adapter and nothing else.

---

## API

### `GET /api/matches/live`

Query parameters, all optional: `league` (comma separated ids), `country`,
`q` (free text over team, league and country).

```json
{
  "matches": [
    {
      "id": 157201,
      "kickoff": "2026-10-29T18:00:00.000Z",
      "league": {
        "id": 39, "name": "Premier League", "country": "England",
        "continent": "Europe", "logo": "...", "flag": "..."
      },
      "status": {
        "short": "2H", "long": "Second Half", "state": "live",
        "elapsed": 65, "extra": null, "isTicking": true, "isOnAir": true
      },
      "teams": {
        "home": { "id": 33, "name": "Manchester United", "logo": "..." },
        "away": { "id": 40, "name": "Liverpool", "logo": "..." }
      },
      "score": { "home": 1, "away": 2 },
      "events": {
        "goals": [
          { "id": "157201:0:Goal:23", "minute": 23, "extra": null,
            "side": "home", "teamId": 33, "player": "B. Fernandes",
            "assist": "A. Garnacho", "kind": "goal" }
        ],
        "cards": [
          { "id": "157201:3:Card:58", "minute": 58, "extra": null,
            "side": "away", "teamId": 40, "player": "C. Jones", "kind": "yellow" }
        ],
        "subs": [
          { "id": "157201:5:subst:64", "minute": 64, "extra": null,
            "side": "home", "teamId": 33,
            "playerIn": "A. Garnacho", "playerOut": "M. Mount" }
        ]
      },
      "observedAt": 1793276722837
    }
  ],
  "meta": {
    "provider": "api-football", "simulated": false,
    "updatedAt": "...", "ageMs": 1240, "refreshMs": 20000,
    "count": 34, "returned": 12, "degraded": false, "error": null,
    "budget": { "limit": 100, "used": 7, "remaining": 93 }
  }
}
```

`status.state` is one of `live`, `halftime`, `break`, `paused`, `finished`,
`scheduled`, `postponed`, `cancelled`, `abandoned`, `unknown` — a stable value
to branch on, so clients never have to know API-Football's status codes.

`league.continent` is one of `Europe`, `South America`,
`North & Central America`, `Africa`, `Asia`, `Oceania`, `International` or
`Other`, and the board arrives **sorted** by continent, then country, then
competition, then kick-off. Clients group the list while preserving the order
they received, so the region ordering is defined in exactly one place
(`server/src/continents.js`).

Grouping is geographic rather than by confederation, because that is how a
reader scans a score board — Australia therefore appears under Oceania even
though its clubs play in the AFC. Continental competitions arrive from
API-Football under the country `World`, so they are placed from their name:
UEFA competitions land in Europe, CONMEBOL in South America, CAF in Africa and
so on, while the World Cup and friendlies stay `International`.

### Why there are no injuries

API-Football's fixture feed carries exactly four event types — `Goal`, `Card`,
`subst` and `Var` — and **no injury events**. An in-match injury is not reported
as anything; it usually just shows up as a substitution.

There is a separate `/injuries` endpoint, and it works on the free plan, but it
answers a different question: who was *unavailable before kick-off*. It costs
one request per fixture, so pulling it for a board of 30 live matches would
spend 30 of a 100/day budget on every refresh. If you want it, the place for it
is a match detail view that fetches on demand — one request per match you open.

`events.goals[].kind` is `goal`, `penalty` or `own-goal`.
`events.cards[].kind` is `yellow`, `red` or `second-yellow`.
`side` is `home` or `away`, which is what lets the UI place an event under the
right team without a lookup.

`events.subs[]` names the two players directly as `playerIn` and `playerOut`
rather than passing through API-Football's ambiguous `player`/`assist` pair.
The mapping follows the documented order (`player` arrives, `assist` is
withdrawn) and is flagged in `normalize.js` as unverified against lineups — see
the note there if subs ever appear reversed.

### `GET /api/leagues`

Competitions currently in play, with a live match count each. Derived from the
cached board, so it costs no upstream request.

### `GET /api/matches/:id`

One match. Served from cache; falls back to a single upstream call only if the
budget allows.

### `GET /api/health`

Provider, freshness, budget. Does not wake the poller.

---

## Notes for the mobile app

The pieces were kept portable on purpose:

- The API is plain JSON over HTTP with no streaming, so React Native works
  without an SSE or WebSocket polyfill. Point it at the server with
  `VITE_API_BASE` / your own constant.
- Everything in `lib/format.js` is pure and has no DOM dependency — the clock,
  the crest monogram colours and the league grouping all port directly.
- `useLiveMatches` only needs `fetch`, `AbortController` and a visibility
  signal; on React Native swap `document.visibilitychange` for `AppState`.
- The components are the only web-specific layer.

The Vite dev server binds to `0.0.0.0`, so you can open the board on a real
phone on the same network — `http://<your-ip>:5173`.

---

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Server and web together |
| `npm run dev:server` | Express only, with `--watch` |
| `npm run dev:web` | Vite only |
| `npm run build` | Production build of the web app into `web/dist` |
| `npm start` | Run the server without watch mode |

## Configuration reference

Everything lives in `server/.env` — see `server/.env.example` for the annotated
list. The settings worth knowing:

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATA_PROVIDER` | `api-football` | `api-football` or `mock`. Falls back to `mock` if the key is missing. |
| `API_FOOTBALL_KEY` | — | Your key. |
| `API_FOOTBALL_HOST` | `v3.football.api-sports.io` | Direct or RapidAPI host. |
| `LEAGUE_IDS` | empty (whole world) | Restrict to specific competitions — see [Picking leagues](#picking-leagues). |
| `DAILY_REQUEST_BUDGET` | `100` | Upstream calls per UTC day. `0` disables the cap. |
| `REFRESH_MS` | derived | Upstream poll interval. Overrides the derived value. |
| `QUIET_REFRESH_MS` | `300000` | Poll interval when **no match is live anywhere**. Never shorter than `REFRESH_MS`. |
| `IDLE_STOP_MS` | `120000` | Pause polling after this long with no clients. |
| `MOCK_MATCHES` | `10` | Simulated matches on the board. |
| `MOCK_SPEED` | `0.3` | Simulated match minutes per real second. |
| `CORS_ORIGIN` | `*` | Comma separated allowed origins. |

## Picking leagues

`LEAGUE_IDS` is a short **whitelist of the few competitions you care about**, not
a list of everything. Leave it empty and you get the whole world, which is the
intended default — filtering it down costs the same single upstream request
either way, and the UI's competition chips already let you narrow the view
without touching config.

League ids are **sparse, not sequential**: they run past 28,000 with large gaps,
so the highest number you see on the website is not a count. There are about
1,240 competitions in play in any given season. To list them with their ids:

```bash
curl -s -H "x-apisports-key: $API_FOOTBALL_KEY" \
  "https://v3.football.api-sports.io/leagues?current=true" \
  | python -c "import json,sys; [print(r['league']['id'], r['country']['name'], r['league']['name']) for r in json.load(sys.stdin)['response']]"
```

Set `LEAGUE_IDS` only when you want the server to *always* ignore everything
else. What ships in `server/.env` is the **first division of every country in
Europe and South America**, plus the UEFA club competitions — 68 ids, each one
listed there beside its country and read from `/leagues` on 2026-11-04.

### Always include the continental cups

This is the one trap in a whitelist of domestic leagues. The first divisions
almost all play at **weekends**, so a board that follows only them sits empty
every midweek evening — and an empty board looks exactly like a broken API.

The cups are what carry Tuesday to Thursday:

| id | Competition | id | Competition |
| --- | --- | --- | --- |
| 2 | UEFA Champions League | 848 | UEFA Conference League |
| 3 | UEFA Europa League | 14 | UEFA Youth League |

For South America the equivalents are `13` (CONMEBOL Libertadores) and `11`
(Sudamericana); neither is enabled by default.

When the filter does hide everything, the board now says so — it reports how
many matches are being played elsewhere instead of claiming there are none.

---

## Security

`server/.env` holds your API key and is gitignored — keep it that way. Copy
`server/.env.example` to get started; it documents every setting.

The server is a public read-only board, so there is nothing to log in to. What
it does protect:

| Risk | What stops it |
| --- | --- |
| Key disclosure | The key never leaves the server process. No response, log line or bundle contains it, and `/api/health` hides the provider, quota and budget behind `ADMIN_TOKEN`. |
| Quota drain | `GET /api/matches/:id/detail` is the only route that can spend a request on demand. It refuses any id that is not already on the board, caches per fixture for `DETAIL_TTL_MS`, collapses concurrent opens into one call, and stops at the daily budget. |
| Request floods | 240 requests per minute per address across all of `/api`. Set `TRUST_PROXY=1` behind a proxy, and leave it `0` otherwise — a caller can spoof `X-Forwarded-For`. |
| Injection and XSS | Responses are JSON with `nosniff`; no query value is ever written into a header or reflected into a body. React escapes all feed text and the app uses no `dangerouslySetInnerHTML`. |
| Clickjacking and sniffing | `Content-Security-Policy`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` and `Cross-Origin-Opener-Policy` on every response. |

`npm test` includes a hostile-input suite (`server/test/security.test.js`) that
runs these as assertions against a real server process: key disclosure, path
traversal out of the served directory, quota drain through invented fixture
ids, header injection, verb tampering, prototype pollution and the rate limit.

Two things to change before putting this on the public internet rather than a
home network: narrow `CORS_ORIGIN` from `*`, and put it behind HTTPS.

## License

[MIT](LICENSE) &copy; Konstantinos Dimitriadis
