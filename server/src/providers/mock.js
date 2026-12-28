import { config } from '../config.js';

/**
 * A simulated live feed. It emits raw API-Football shaped fixtures so the rest
 * of the server treats it exactly like the real provider - useful for building
 * the UI without spending a single request of your daily quota.
 *
 * Time is compressed: MOCK_SPEED simulated match minutes pass per real second,
 * so a full match plays out in a few minutes and the board never goes quiet.
 */

const LEAGUES = [
  { id: 39, name: 'Premier League', country: 'England', teams: ['Arsenal', 'Liverpool', 'Manchester City', 'Chelsea', 'Newcastle United', 'Aston Villa', 'Tottenham Hotspur', 'Brighton'] },
  { id: 140, name: 'La Liga', country: 'Spain', teams: ['Real Madrid', 'Barcelona', 'Atletico Madrid', 'Athletic Club', 'Real Sociedad', 'Villarreal', 'Real Betis', 'Sevilla'] },
  { id: 135, name: 'Serie A', country: 'Italy', teams: ['Inter', 'Juventus', 'AC Milan', 'Napoli', 'Atalanta', 'Roma', 'Lazio', 'Fiorentina'] },
  { id: 78, name: 'Bundesliga', country: 'Germany', teams: ['Bayern Munchen', 'Bayer Leverkusen', 'Borussia Dortmund', 'RB Leipzig', 'Eintracht Frankfurt', 'VfB Stuttgart'] },
  { id: 61, name: 'Ligue 1', country: 'France', teams: ['Paris Saint Germain', 'Monaco', 'Marseille', 'Lille', 'Lyon', 'Nice'] },
  { id: 197, name: 'Super League 1', country: 'Greece', teams: ['Olympiacos', 'Panathinaikos', 'AEK Athens', 'PAOK', 'Aris', 'OFI'] },
  { id: 71, name: 'Serie A', country: 'Brazil', teams: ['Flamengo', 'Palmeiras', 'Botafogo', 'Sao Paulo', 'Corinthians', 'Fluminense'] },
  { id: 262, name: 'Liga MX', country: 'Mexico', teams: ['Club America', 'Tigres UANL', 'Monterrey', 'Guadalajara', 'Cruz Azul', 'Pumas UNAM'] },
  { id: 98, name: 'J1 League', country: 'Japan', teams: ['Vissel Kobe', 'Kawasaki Frontale', 'Yokohama F. Marinos', 'Urawa Reds', 'Kashima Antlers', 'FC Tokyo'] },
  { id: 253, name: 'Major League Soccer', country: 'USA', teams: ['Inter Miami', 'LA Galaxy', 'Seattle Sounders', 'Columbus Crew', 'Atlanta United', 'LAFC'] },
  { id: 88, name: 'Eredivisie', country: 'Netherlands', teams: ['Ajax', 'PSV', 'Feyenoord', 'AZ Alkmaar', 'Twente', 'Utrecht'] },
  { id: 94, name: 'Primeira Liga', country: 'Portugal', teams: ['Benfica', 'Porto', 'Sporting CP', 'Braga', 'Vitoria Guimaraes', 'Rio Ave'] },
  { id: 128, name: 'Liga Profesional', country: 'Argentina', teams: ['River Plate', 'Boca Juniors', 'Racing Club', 'Independiente', 'San Lorenzo', 'Velez Sarsfield'] },
];

const SURNAMES = [
  'Almeida', 'Andersen', 'Bakker', 'Bennani', 'Bergkamp', 'Cardoso', 'Castillo', 'Chalobah',
  'Demir', 'Dias', 'Doku', 'Eriksen', 'Fernandes', 'Gakpo', 'Gomez', 'Haaland', 'Hirano',
  'Ibrahim', 'Jankovic', 'Kaneko', 'Keita', 'Kovacic', 'Lindstrom', 'Lopes', 'Maeda',
  'Mendes', 'Mitrovic', 'Nakamura', 'Ndiaye', 'Nunez', 'Okafor', 'Ozdemir', 'Papadopoulos',
  'Pereira', 'Quintero', 'Ramos', 'Reyna', 'Rossi', 'Sabitzer', 'Salah', 'Santos', 'Schmid',
  'Silva', 'Sorensen', 'Suzuki', 'Tavares', 'Tsimikas', 'Valverde', 'Vargas', 'Wirtz',
];

const INITIALS = 'ABCDEFGHIJKLMNOPRSTVWZ';

const SIM = {
  firstHalf: 45,
  halfTimeBreak: 3,
  secondHalf: 45,
  fullTimeHold: 12,
};
const CYCLE = SIM.firstHalf + SIM.halfTimeBreak + SIM.secondHalf + SIM.fullTimeHold;

/** Deterministic PRNG so a given seed always produces the same match script. */
const rngFrom = (seed) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const pick = (random, list) => list[Math.floor(random() * list.length)];

const squadFor = (teamId, size = 11) => {
  const random = rngFrom(teamId * 7919);
  return Array.from({ length: size }, (_, index) => ({
    id: teamId * 100 + index,
    name: `${INITIALS[Math.floor(random() * INITIALS.length)]}. ${pick(random, SURNAMES)}`,
  }));
};

/** Three-line formations only, so the shirt positions below always add to 11. */
const FORMATIONS = ['4-4-2', '4-3-3', '3-5-2', '5-3-2'];

const positionsFor = (formation) => [
  'G',
  ...formation
    .split('-')
    .flatMap((line, index) => Array.from({ length: Number(line) }, () => 'DMF'[index])),
];

/**
 * A line-up for the match page. Ids follow the same rule as the squad, so they
 * do not resolve on the feed's photo host and the UI falls back to a monogram -
 * which is exactly the path a real player with no photo takes.
 */
const lineupFor = (team, random) => {
  const formation = pick(random, FORMATIONS);
  const positions = positionsFor(formation);
  const squad = squadFor(team.id, 18);
  const shirt = (player, index) => ({
    player: { id: player.id, name: player.name, number: index + 1, pos: positions[index] ?? 'M', grid: null },
  });

  return {
    team: { id: team.id, name: team.name, logo: team.logo, colors: null },
    coach: { id: team.id, name: `${pick(random, SURNAMES)}`, photo: null },
    formation,
    startXI: squad.slice(0, 11).map(shirt),
    substitutes: squad.slice(11).map((player, index) => shirt(player, index + 11)),
  };
};

/** Counted off the real event list so the board and the match page agree. */
const cardCount = (events, teamId, detail) =>
  events.filter(
    (event) => event.type === 'Card' && event.team.id === teamId && event.detail.includes(detail),
  ).length;

/** Believable totals, scaled to how much of the match has been played. */
const MOCK_STATS = [
  ['Shots on Goal', 1, 8],
  ['Shots off Goal', 1, 9],
  ['Total Shots', 4, 20],
  ['Blocked Shots', 0, 5],
  ['Fouls', 4, 17],
  ['Corner Kicks', 0, 10],
  ['Offsides', 0, 5],
  ['Goalkeeper Saves', 0, 7],
  ['Total passes', 160, 640],
];

const statsFor = (team, events, played, random, possession) => ({
  team: { id: team.id, name: team.name, logo: team.logo },
  statistics: [
    { type: 'Ball Possession', value: `${possession}%` },
    ...MOCK_STATS.map(([type, low, high]) => ({
      type,
      value: Math.round((low + random() * (high - low)) * played),
    })),
    { type: 'Yellow Cards', value: cardCount(events, team.id, 'Yellow') },
    { type: 'Red Cards', value: cardCount(events, team.id, 'Red') },
    { type: 'expected_goals', value: (random() * 2.6 * played).toFixed(2) },
  ],
});

const teamAt = (league, index) => ({
  id: league.id * 1000 + index,
  name: league.teams[index],
  logo: null,
});

/** Rolls a believable 90 minute script of goals and bookings up front. */
const buildScript = (seed, home, away) => {
  const random = rngFrom(seed);
  const squads = { home: squadFor(home.id), away: squadFor(away.id) };
  const events = [];

  const addEvent = (minute, side, type, detail) => {
    events.push({
      minute: Math.max(1, Math.min(90, minute)),
      side,
      type,
      detail,
      player: pick(random, squads[side]),
    });
  };

  const goalCount = Math.floor(random() * 5); // 0-4 goals
  for (let i = 0; i < goalCount; i += 1) {
    const roll = random();
    const detail = roll > 0.92 ? 'Own Goal' : roll > 0.82 ? 'Penalty' : 'Normal Goal';
    addEvent(Math.ceil(random() * 90), random() > 0.5 ? 'home' : 'away', 'Goal', detail);
  }

  const yellowCount = Math.floor(random() * 5); // 0-4 yellows
  for (let i = 0; i < yellowCount; i += 1) {
    addEvent(Math.ceil(random() * 90), random() > 0.5 ? 'home' : 'away', 'Card', 'Yellow Card');
  }

  if (random() > 0.78) {
    addEvent(40 + Math.ceil(random() * 50), random() > 0.5 ? 'home' : 'away', 'Card', 'Red Card');
  }

  // Substitutions: one to three a side, in the usual second-half window.
  ['home', 'away'].forEach((side) => {
    const count = 1 + Math.floor(random() * 3);
    for (let i = 0; i < count; i += 1) {
      const squad = squads[side];
      const playerOut = pick(random, squad);
      let playerIn = pick(random, squad);
      for (let guard = 0; playerIn.id === playerOut.id && guard < 8; guard += 1) {
        playerIn = pick(random, squad);
      }
      events.push({
        minute: Math.min(90, 46 + Math.ceil(random() * 44)),
        side,
        type: 'subst',
        detail: 'Substitution 1',
        player: playerIn,
        assist: playerOut,
      });
    }
  });

  events.sort((a, b) => a.minute - b.minute);
  return { events, squads };
};

/** Maps a position inside the simulated cycle to a status plus a clock. */
const statusAt = (position) => {
  if (position < SIM.firstHalf) {
    return { short: '1H', long: 'First Half', elapsed: Math.max(1, Math.ceil(position)) };
  }
  if (position < SIM.firstHalf + SIM.halfTimeBreak) {
    return { short: 'HT', long: 'Halftime', elapsed: 45 };
  }
  const played = position - SIM.firstHalf - SIM.halfTimeBreak;
  if (played < SIM.secondHalf) {
    return {
      short: '2H',
      long: 'Second Half',
      elapsed: Math.min(90, 45 + Math.max(1, Math.ceil(played))),
    };
  }
  return { short: 'FT', long: 'Match Finished', elapsed: 90 };
};

export const createMockProvider = () => {
  const speed = Number.parseFloat(process.env.MOCK_SPEED) || 0.3;
  const startedAt = Date.now();

  // Pick distinct league/team pairings once, then give each match its own
  // starting offset so the board shows every phase of a matchday at once.
  const slots = [];
  const usedTeams = new Set();
  const setupRandom = rngFrom(Date.now() & 0xffff);

  for (let i = 0; i < config.mock.matches; i += 1) {
    const league = LEAGUES[i % LEAGUES.length];
    const available = league.teams
      .map((_, index) => index)
      .filter((index) => !usedTeams.has(`${league.id}:${index}`));
    if (available.length < 2) continue;

    const homeIndex = available.splice(Math.floor(setupRandom() * available.length), 1)[0];
    const awayIndex = available.splice(Math.floor(setupRandom() * available.length), 1)[0];
    usedTeams.add(`${league.id}:${homeIndex}`);
    usedTeams.add(`${league.id}:${awayIndex}`);

    slots.push({
      fixtureId: 900000 + i,
      league,
      home: teamAt(league, homeIndex),
      away: teamAt(league, awayIndex),
      offset: setupRandom() * CYCLE,
      cycle: -1,
      script: null,
    });
  }

  const fixtureFor = (slot, now) => {
    const simMinutes = ((now - startedAt) / 1000) * speed + slot.offset;
    const cycle = Math.floor(simMinutes / CYCLE);
    const position = simMinutes - cycle * CYCLE;

    // A new cycle means a brand new match, so re-roll the script.
    if (slot.cycle !== cycle) {
      slot.cycle = cycle;
      slot.script = buildScript(slot.fixtureId * 31 + cycle * 7, slot.home, slot.away);
    }

    const status = statusAt(position);
    const visible = slot.script.events.filter((event) => event.minute <= status.elapsed);

    const score = { home: 0, away: 0 };
    const events = visible.map((event) => {
      if (event.type === 'Goal') {
        // An own goal credits the opposing side.
        const scoringSide =
          event.detail === 'Own Goal' ? (event.side === 'home' ? 'away' : 'home') : event.side;
        score[scoringSide] += 1;
      }
      const team = event.side === 'home' ? slot.home : slot.away;
      return {
        time: { elapsed: event.minute, extra: null },
        team: { id: team.id, name: team.name, logo: team.logo },
        player: { id: event.player.id, name: event.player.name },
        assist: event.assist
          ? { id: event.assist.id, name: event.assist.name }
          : { id: null, name: null },
        type: event.type,
        detail: event.detail,
        comments: null,
      };
    });

    const kickoff = new Date(now - (position * 60_000) / Math.max(speed, 0.01));

    return {
      fixture: {
        id: slot.fixtureId,
        referee: null,
        timezone: 'UTC',
        date: kickoff.toISOString(),
        timestamp: Math.floor(kickoff.getTime() / 1000),
        status: { long: status.long, short: status.short, elapsed: status.elapsed, extra: null },
      },
      league: {
        id: slot.league.id,
        name: slot.league.name,
        country: slot.league.country,
        logo: null,
        flag: null,
        season: new Date().getUTCFullYear(),
        round: 'Regular Season',
      },
      teams: { home: slot.home, away: slot.away },
      goals: score,
      score: { halftime: {}, fulltime: {}, extratime: {}, penalty: {} },
      events,
    };
  };

  return {
    name: 'mock',
    costPerRefresh: 0,

    async fetchLive() {
      const now = Date.now();
      const fixtures = slots
        .map((slot) => fixtureFor(slot, now))
        // A live board only shows matches that are actually on air.
        .filter((fixture) => fixture.fixture.status.short !== 'FT');
      return { fixtures, quota: null };
    },

    /**
     * One fixture, with the analytics the real `/fixtures?id=` adds on top of
     * the list feed - statistics, line-ups - which is what the match page reads.
     */
    async fetchFixture(id) {
      const now = Date.now();
      const slot = slots.find((entry) => String(entry.fixtureId) === String(id));
      if (!slot) return { fixtures: [], quota: null };

      const fixture = fixtureFor(slot, now);
      const random = rngFrom(slot.fixtureId * 13 + slot.cycle * 3);
      const played = Math.min(1, Math.max(0.1, (fixture.fixture.status.elapsed ?? 1) / 90));
      const possession = Math.round(38 + random() * 24);

      return {
        fixtures: [
          {
            ...fixture,
            lineups: [lineupFor(slot.home, random), lineupFor(slot.away, random)],
            statistics: [
              statsFor(slot.home, fixture.events, played, random, possession),
              statsFor(slot.away, fixture.events, played, random, 100 - possession),
            ],
            players: [],
          },
        ],
        quota: null,
      };
    },
  };
};
