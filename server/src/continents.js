/**
 * Country -> continent, so the board can be read one region at a time.
 *
 * Grouping is geographic rather than by confederation, because that is how a
 * reader scans a score board. Australia therefore sits in Oceania even though
 * its clubs play under the AFC.
 */

export const CONTINENT_ORDER = [
  'Europe',
  'South America',
  'North & Central America',
  'Africa',
  'Asia',
  'Oceania',
  'International',
  'Other',
];

const COUNTRIES = {
  Europe: [
    'albania', 'andorra', 'armenia', 'austria', 'azerbaijan', 'belarus', 'belgium',
    'bosnia and herzegovina', 'bulgaria', 'croatia', 'cyprus', 'czech republic', 'czechia',
    'denmark', 'england', 'estonia', 'faroe islands', 'finland', 'france', 'georgia',
    'germany', 'gibraltar', 'greece', 'hungary', 'iceland', 'ireland', 'republic of ireland',
    'israel', 'italy', 'kazakhstan', 'kosovo', 'latvia', 'liechtenstein', 'lithuania',
    'luxembourg', 'malta', 'moldova', 'monaco', 'montenegro', 'netherlands', 'macedonia',
    'north macedonia', 'northern ireland', 'norway', 'poland', 'portugal', 'romania',
    'russia', 'san marino', 'scotland', 'serbia', 'slovakia', 'slovenia', 'spain',
    'sweden', 'switzerland', 'turkey', 'ukraine', 'wales',
  ],
  'South America': [
    'argentina', 'bolivia', 'brazil', 'chile', 'colombia', 'ecuador', 'paraguay',
    'peru', 'uruguay', 'venezuela',
  ],
  'North & Central America': [
    'usa', 'united states', 'canada', 'mexico', 'costa rica', 'panama', 'honduras',
    'guatemala', 'el salvador', 'nicaragua', 'belize', 'jamaica', 'haiti', 'cuba',
    'dominican republic', 'trinidad and tobago', 'curacao', 'puerto rico', 'bermuda',
    'barbados', 'guadeloupe', 'martinique', 'antigua and barbuda', 'aruba', 'bahamas',
    'cayman islands', 'dominica', 'grenada', 'guyana', 'montserrat', 'saint kitts and nevis',
    'saint lucia', 'suriname',
  ],
  Africa: [
    'algeria', 'angola', 'benin', 'botswana', 'burkina faso', 'burundi', 'cameroon',
    'cape verde', 'cape verde islands', 'central african republic', 'chad', 'comoros',
    'congo', 'congo dr', 'dr congo', 'ivory coast', 'djibouti', 'egypt',
    'equatorial guinea', 'eritrea', 'eswatini', 'ethiopia', 'gabon', 'gambia', 'ghana',
    'guinea', 'guinea bissau', 'kenya', 'lesotho', 'liberia', 'libya', 'madagascar',
    'malawi', 'mali', 'mauritania', 'mauritius', 'morocco', 'mozambique', 'namibia',
    'niger', 'nigeria', 'rwanda', 'senegal', 'seychelles', 'sierra leone', 'somalia',
    'south africa', 'south sudan', 'sudan', 'tanzania', 'togo', 'tunisia', 'uganda',
    'zambia', 'zimbabwe',
  ],
  Asia: [
    'afghanistan', 'bahrain', 'bangladesh', 'bhutan', 'brunei', 'cambodia', 'china',
    'chinese taipei', 'taiwan', 'hong kong', 'india', 'indonesia', 'iran', 'iraq',
    'japan', 'jordan', 'kuwait', 'kyrgyzstan', 'laos', 'lebanon', 'macao', 'malaysia',
    'maldives', 'mongolia', 'myanmar', 'nepal', 'north korea', 'oman', 'pakistan',
    'palestine', 'philippines', 'qatar', 'saudi arabia', 'singapore', 'south korea',
    'korea republic', 'sri lanka', 'syria', 'tajikistan', 'thailand', 'timor leste',
    'turkmenistan', 'united arab emirates', 'uae', 'uzbekistan', 'vietnam', 'yemen',
  ],
  Oceania: [
    'australia', 'new zealand', 'fiji', 'new caledonia', 'papua new guinea', 'samoa',
    'american samoa', 'solomon islands', 'tahiti', 'tonga', 'vanuatu', 'cook islands',
  ],
};

/** API-Football hyphenates country names, so flatten punctuation before lookup. */
const normalizeKey = (value) =>
  String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const BY_COUNTRY = new Map();
Object.entries(COUNTRIES).forEach(([continent, countries]) => {
  countries.forEach((country) => BY_COUNTRY.set(country, continent));
});

/**
 * Continental competitions are filed under the country "World", so the name is
 * the only clue to where they belong. Confederation acronyms first, then plain
 * region words for things like "World Cup - Qualification Europe".
 */
const COMPETITION_HINTS = [
  [/\buefa\b|\beurop/i, 'Europe'],
  [/\bconmebol\b|libertadores|sudamericana|recopa|south america/i, 'South America'],
  [/\bconcacaf\b|north america|central america|caribbean|gold cup/i, 'North & Central America'],
  [/\bcaf\b|\bafric/i, 'Africa'],
  [/\bafc\b|\basian?\b/i, 'Asia'],
  [/\bofc\b|oceania/i, 'Oceania'],
];

const INTERNATIONAL = /\bworld\b|friendl|olympic|\bfifa\b/i;

export const continentOf = (league) => {
  const byCountry = BY_COUNTRY.get(normalizeKey(league?.country));
  if (byCountry) return byCountry;

  const name = String(league?.name ?? '');
  const hint = COMPETITION_HINTS.find(([pattern]) => pattern.test(name));
  if (hint) return hint[1];

  if (INTERNATIONAL.test(name) || normalizeKey(league?.country) === 'world') {
    return 'International';
  }

  return 'Other';
};

/** Sort key, so an unknown region lands at the bottom rather than the top. */
export const continentRank = (continent) => {
  const index = CONTINENT_ORDER.indexOf(continent);
  return index === -1 ? CONTINENT_ORDER.length : index;
};
