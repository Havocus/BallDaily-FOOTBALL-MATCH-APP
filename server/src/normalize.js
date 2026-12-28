/**
 * Translates raw API-Football v3 fixtures into the flat, render-ready shape the
 * UI consumes. The mock provider emits the same raw shape on purpose, so both
 * providers travel through exactly this code path.
 */

import { continentOf } from './continents.js';

const STATE_BY_STATUS = {
  TBD: 'scheduled',
  NS: 'scheduled',
  '1H': 'live',
  '2H': 'live',
  ET: 'live',
  P: 'live',
  LIVE: 'live',
  HT: 'halftime',
  BT: 'break',
  SUSP: 'paused',
  INT: 'paused',
  FT: 'finished',
  AET: 'finished',
  PEN: 'finished',
  AWD: 'finished',
  WO: 'finished',
  PST: 'postponed',
  CANC: 'cancelled',
  ABD: 'abandoned',
};

/** States where a running match clock should be shown. */
const TICKING = new Set(['live']);
/** States that belong on a "live now" board. */
const ON_AIR = new Set(['live', 'halftime', 'break', 'paused']);

const classifyGoal = (detail = '') => {
  const value = detail.toLowerCase();
  if (value.includes('own')) return 'own-goal';
  if (value.includes('penalty')) return 'penalty';
  return 'goal';
};

const classifyCard = (detail = '') => {
  const value = detail.toLowerCase();
  if (value.includes('second') && value.includes('yellow')) return 'second-yellow';
  if (value.includes('red')) return 'red';
  if (value.includes('yellow')) return 'yellow';
  return null;
};

/** "Missed Penalty" arrives as a Goal event but never changes the score. */
const isMissedPenalty = (detail) => String(detail ?? '').toLowerCase().includes('missed');

const minuteOf = (event) => {
  const elapsed = Number(event?.time?.elapsed);
  return Number.isFinite(elapsed) ? elapsed : null;
};

const extraOf = (event) => {
  const extra = Number(event?.time?.extra);
  return Number.isFinite(extra) && extra > 0 ? extra : null;
};

const cleanName = (value) => {
  const name = String(value ?? '').trim();
  return name.length ? name : 'Unknown player';
};

const byMinute = (a, b) => (a.minute ?? 0) - (b.minute ?? 0) || (a.extra ?? 0) - (b.extra ?? 0);

const normalizeTeam = (team) => ({
  id: team?.id ?? null,
  name: String(team?.name ?? 'Unknown').trim(),
  logo: team?.logo ?? null,
});

const normalizeStatus = (fixture) => {
  const short = String(fixture?.status?.short ?? 'NS').toUpperCase();
  const state = STATE_BY_STATUS[short] ?? 'unknown';
  const elapsed = Number(fixture?.status?.elapsed);
  const extra = Number(fixture?.status?.extra);

  return {
    short,
    long: fixture?.status?.long ?? short,
    state,
    elapsed: Number.isFinite(elapsed) ? elapsed : null,
    extra: Number.isFinite(extra) && extra > 0 ? extra : null,
    isTicking: TICKING.has(state),
    isOnAir: ON_AIR.has(state),
  };
};

/**
 * Splits the raw event feed into the three lists the cards display: who scored,
 * who got booked, and who came on.
 *
 * There is no injury event type in this feed - API-Football reports only Goal,
 * Card, subst and Var. Pre-match absentees live behind a separate /injuries
 * endpoint, one request per fixture.
 */
const normalizeEvents = (rawEvents, fixtureId, homeId) => {
  const goals = [];
  const cards = [];
  const subs = [];

  (Array.isArray(rawEvents) ? rawEvents : []).forEach((event, index) => {
    const type = String(event?.type ?? '').toLowerCase();
    const minute = minuteOf(event);
    const extra = extraOf(event);
    const base = {
      id: `${fixtureId}:${index}:${event?.type ?? '?'}:${minute ?? '?'}`,
      minute,
      extra,
      teamId: event?.team?.id ?? null,
      side: event?.team?.id != null && event.team.id === homeId ? 'home' : 'away',
      player: cleanName(event?.player?.name),
    };

    if (type === 'goal' && !isMissedPenalty(event?.detail)) {
      goals.push({
        ...base,
        kind: classifyGoal(event?.detail),
        assist: event?.assist?.name ? cleanName(event.assist.name) : null,
      });
      return;
    }

    if (type === 'card') {
      const kind = classifyCard(event?.detail);
      if (kind) cards.push({ ...base, kind });
      return;
    }

    if (type === 'subst') {
      const { player, ...rest } = base;
      // API-Football documents `player` as the arriving player and `assist` as
      // the one withdrawn.
      // shortcut: not confirmed against lineups - the free plan's live fixtures
      // are minor leagues that carry none, and the `last` parameter is blocked.
      // To verify, run `fixtures?id=<id>` on a fixture that has lineups and
      // check which name sits in `substitutes`; swap the two lines below if
      // reversed.
      subs.push({
        ...rest,
        playerIn: player,
        playerOut: event?.assist?.name ? cleanName(event.assist.name) : null,
      });
    }
  });

  goals.sort(byMinute);
  cards.sort(byMinute);
  subs.sort(byMinute);
  return { goals, cards, subs };
};

/**
 * Match analytics. Only `/fixtures?id=` carries these - the live list feed does
 * not - so they arrive through a separate, budgeted call (see store.js).
 *
 * The order below is how a match page reads; anything the feed adds later is
 * appended rather than dropped.
 */
const STAT_ORDER = [
  'Ball Possession',
  'Total Shots',
  'Shots on Goal',
  'Shots off Goal',
  'Blocked Shots',
  'Shots insidebox',
  'Shots outsidebox',
  'expected_goals',
  'Corner Kicks',
  'Offsides',
  'Fouls',
  'Yellow Cards',
  'Red Cards',
  'Goalkeeper Saves',
  'Total passes',
  'Passes accurate',
  'Passes %',
];

/** Only the feed labels that do not read as plain English. */
const STAT_LABEL = {
  expected_goals: 'Expected goals',
  'Shots insidebox': 'Shots inside box',
  'Shots outsidebox': 'Shots outside box',
  'Total passes': 'Passes',
  'Passes accurate': 'Passes completed',
  'Passes %': 'Pass accuracy',
  'Goalkeeper Saves': 'Saves',
  'Ball Possession': 'Possession',
  'Corner Kicks': 'Corners',
};

/** `value` arrives as a number, as "34%" or "0.33", or as null for none. */
const statNumber = (value) => {
  const parsed = Number.parseFloat(String(value ?? '').replace('%', ''));
  return Number.isFinite(parsed) ? parsed : 0;
};

const statText = (value) => (value == null ? '0' : String(value));

const sideOf = (teamId, homeId) => (String(teamId) === String(homeId) ? 'home' : 'away');

const normalizeStatistics = (rawStats, homeId) => {
  const sides = { home: new Map(), away: new Map() };

  (Array.isArray(rawStats) ? rawStats : []).forEach((entry) => {
    const side = sides[sideOf(entry?.team?.id, homeId)];
    (Array.isArray(entry?.statistics) ? entry.statistics : []).forEach((stat) => {
      if (stat?.type) side.set(String(stat.type), stat.value);
    });
  });

  return [...new Set([...STAT_ORDER, ...sides.home.keys(), ...sides.away.keys()])]
    .filter((type) => sides.home.has(type) || sides.away.has(type))
    .map((type) => ({
      label: STAT_LABEL[type] ?? type,
      home: statText(sides.home.get(type)),
      away: statText(sides.away.get(type)),
      homeNum: statNumber(sides.home.get(type)),
      awayNum: statNumber(sides.away.get(type)),
    }));
};

/**
 * Lineup players carry no photo of their own, but the feed's media host serves
 * one per player id. A missing file 404s and the UI falls back to a monogram.
 */
const photoOf = (id) =>
  id == null ? null : `https://media.api-sports.io/football/players/${id}.png`;

const normalizePlayer = (entry) => {
  const player = entry?.player ?? entry ?? {};
  const number = Number(player.number);
  return {
    id: player.id ?? null,
    name: cleanName(player.name),
    number: Number.isFinite(number) ? number : null,
    pos: player.pos ?? null,
    photo: photoOf(player.id),
  };
};

const normalizeLineup = (entry) => ({
  formation: entry?.formation ?? null,
  coach: entry?.coach?.name
    ? { name: cleanName(entry.coach.name), photo: entry.coach.photo ?? null }
    : null,
  startXI: (Array.isArray(entry?.startXI) ? entry.startXI : []).map((player) =>
    normalizePlayer(player),
  ),
  substitutes: (Array.isArray(entry?.substitutes) ? entry.substitutes : []).map((player) =>
    normalizePlayer(player),
  ),
});

const normalizeLineups = (rawLineups, homeId) => {
  const sides = { home: null, away: null };
  (Array.isArray(rawLineups) ? rawLineups : []).forEach((entry) => {
    sides[sideOf(entry?.team?.id, homeId)] = normalizeLineup(entry);
  });
  return sides;
};

/**
 * The extra blocks `/fixtures?id=` adds on top of a board fixture. Minor
 * competitions carry none of it, so empty is a normal answer here, not a fault.
 */
export const normalizeDetail = (raw, homeId) => ({
  stats: normalizeStatistics(raw?.statistics, homeId),
  lineups: normalizeLineups(raw?.lineups, homeId),
});

export const normalizeFixture = (raw, observedAt = Date.now()) => {
  const fixture = raw?.fixture ?? {};
  const home = normalizeTeam(raw?.teams?.home);
  const away = normalizeTeam(raw?.teams?.away);
  const id = fixture.id ?? `${home.id}-${away.id}-${fixture.timestamp ?? 0}`;

  return {
    id,
    kickoff: fixture.date ?? null,
    kickoffTimestamp: fixture.timestamp ?? null,
    league: {
      id: raw?.league?.id ?? null,
      name: raw?.league?.name ?? 'Unknown competition',
      country: raw?.league?.country ?? '',
      continent: continentOf(raw?.league),
      logo: raw?.league?.logo ?? null,
      flag: raw?.league?.flag ?? null,
      round: raw?.league?.round ?? '',
    },
    status: normalizeStatus(fixture),
    teams: { home, away },
    score: {
      home: Number.isFinite(Number(raw?.goals?.home)) ? Number(raw.goals.home) : 0,
      away: Number.isFinite(Number(raw?.goals?.away)) ? Number(raw.goals.away) : 0,
    },
    events: normalizeEvents(raw?.events, id, home.id),
    // Lets the client tick the clock forward smoothly between polls.
    observedAt,
  };
};

export const normalizeFixtures = (rawList, observedAt = Date.now()) =>
  (Array.isArray(rawList) ? rawList : [])
    .map((raw) => {
      try {
        return normalizeFixture(raw, observedAt);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
