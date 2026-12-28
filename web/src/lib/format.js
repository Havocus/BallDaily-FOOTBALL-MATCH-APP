/** Presentation helpers. No React, no fetching - just data in, strings out. */

const REGULATION = { '1H': 45, '2H': 90, ET: 120, P: 120, LIVE: 90 };

const timeFormatter = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
});

export const kickoffTime = (iso) => {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : timeFormatter.format(date);
};

/**
 * The current match minute, or null when no clock applies.
 *
 * The server stamps every match with `observedAt`, so between polls we advance
 * the minute locally instead of letting it sit frozen.
 */
export const liveMinute = (match, now = Date.now()) => {
  const { status, observedAt } = match;
  if (status.elapsed == null) return null;
  if (!status.isTicking) return status.elapsed;
  return status.elapsed + Math.max(0, Math.floor((now - observedAt) / 60_000));
};

/**
 * How far through the match we are, 0 to 1, for the progress rail. Null when
 * there is nothing to show - a fixture that has not kicked off, or was called off.
 */
export const matchProgress = (match, now = Date.now()) => {
  const { state, short, isOnAir } = match.status;
  if (state === 'finished') return 1;
  // The server already decides what counts as on air; re-listing the states
  // here would mean two copies of that rule.
  if (!isOnAir) return null;

  const minute = liveMinute(match, now);
  if (minute == null) return null;

  // Measured over the whole match, so REGULATION (a per-half stoppage
  // threshold, 1H -> 45) is deliberately not used here.
  const full = short === 'ET' || short === 'P' ? 120 : 90;
  return Math.min(1, Math.max(0, minute / full));
};

/**
 * The running clock. Past the end of a half we switch to the familiar
 * stoppage-time form, 45+2.
 */
export const matchClock = (match, now = Date.now()) => {
  const { status } = match;

  switch (status.state) {
    case 'halftime':
      return { label: 'HT', title: 'Halftime', pulsing: false };
    case 'break':
      return { label: 'ET', title: 'Extra time break', pulsing: false };
    case 'paused':
      return {
        label: status.short === 'SUSP' ? 'SUSP' : 'INT',
        title: status.long,
        pulsing: false,
      };
    case 'finished':
      return {
        label: status.short === 'PEN' ? 'PEN' : status.short === 'AET' ? 'AET' : 'FT',
        title: status.long,
        pulsing: false,
      };
    case 'scheduled':
      return { label: kickoffTime(match.kickoff) || 'NS', title: status.long, pulsing: false };
    default:
      break;
  }

  const minute = liveMinute(match, now);
  if (minute == null) {
    return { label: status.short, title: status.long, pulsing: true };
  }

  const regulation = REGULATION[status.short] ?? 90;

  if (minute > regulation) {
    return {
      label: `${regulation}+${minute - regulation}`,
      title: `${status.long}, stoppage time`,
      pulsing: true,
    };
  }

  return { label: `${minute}'`, title: status.long, pulsing: true };
};

/** Up to two letters for the fallback crest. */
export const initialsOf = (name) => {
  const words = String(name ?? '')
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

  if (!words.length) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
};

/** Stable hue per club so a crest-less team always looks the same. */
export const hueOf = (name) => {
  let hash = 0;
  const text = String(name ?? '');
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) % 360_000;
  }
  return hash % 360;
};

export const minuteLabel = (event) =>
  event.extra ? `${event.minute}+${event.extra}'` : `${event.minute ?? '?'}'`;

export const relativeAge = (ms) => {
  if (ms == null) return 'never';
  if (ms < 5_000) return 'just now';
  if (ms < 60_000) return `${Math.round(ms / 1000)}s ago`;
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m ago`;
  return `${Math.round(ms / 3_600_000)}h ago`;
};

export const pluralize = (count, singular, plural = `${singular}s`) =>
  `${count} ${count === 1 ? singular : plural}`;

/**
 * Groups the flat board into continent sections, each holding its competitions.
 *
 * The server already sorts by continent, then country, then competition, then
 * kick-off, so grouping only has to preserve the order it received - which
 * keeps the region ordering defined in exactly one place.
 */
export const groupByContinent = (matches) => {
  const continents = new Map();

  matches.forEach((match) => {
    const name = match.league.continent || 'Other';

    let region = continents.get(name);
    if (!region) {
      region = { continent: name, count: 0, leagues: new Map() };
      continents.set(name, region);
    }
    region.count += 1;

    const key = String(match.league.id);
    const league = region.leagues.get(key);
    if (league) league.matches.push(match);
    else region.leagues.set(key, { league: match.league, matches: [match] });
  });

  return [...continents.values()].map((region) => ({
    continent: region.continent,
    count: region.count,
    leagues: [...region.leagues.values()],
  }));
};
