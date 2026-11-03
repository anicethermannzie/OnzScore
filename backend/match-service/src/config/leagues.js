const CLUB_LEAGUES = [
  { id: 39, name: 'Premier League', country: 'England' },
  { id: 140, name: 'La Liga', country: 'Spain' },
  { id: 135, name: 'Serie A', country: 'Italy' },
  { id: 78, name: 'Bundesliga', country: 'Germany' },
  { id: 61, name: 'Ligue 1', country: 'France' },
  { id: 2, name: 'Champions League', country: 'World' },
  { id: 3, name: 'Europa League', country: 'World' },
  { id: 253, name: 'MLS', country: 'USA' },
  { id: 88, name: 'Eredivisie', country: 'Netherlands' },
  { id: 94, name: 'Liga Portugal', country: 'Portugal' },
  { id: 71, name: 'Brazilian Serie A', country: 'Brazil' },
  // Added after beta feedback: the European leagues the v2 engine rates, plus Saudi Arabia.
  { id: 848, name: 'UEFA Conference League', country: 'World' },
  { id: 40, name: 'Championship', country: 'England' },
  { id: 141, name: 'La Liga 2', country: 'Spain' },
  { id: 136, name: 'Serie B', country: 'Italy' },
  { id: 79, name: '2. Bundesliga', country: 'Germany' },
  { id: 62, name: 'Ligue 2', country: 'France' },
  { id: 144, name: 'Jupiler Pro League', country: 'Belgium' },
  { id: 203, name: 'Süper Lig', country: 'Turkey' },
  { id: 179, name: 'Scottish Premiership', country: 'Scotland' },
  { id: 218, name: 'Austrian Bundesliga', country: 'Austria' },
  { id: 207, name: 'Swiss Super League', country: 'Switzerland' },
  { id: 197, name: 'Greek Super League', country: 'Greece' },
  { id: 119, name: 'Danish Superliga', country: 'Denmark' },
  { id: 345, name: 'Czech First League', country: 'Czech-Republic' },
  { id: 106, name: 'Ekstraklasa', country: 'Poland' },
  { id: 283, name: 'Liga I', country: 'Romania' },
  { id: 210, name: 'HNL', country: 'Croatia' },
  { id: 286, name: 'Serbian SuperLiga', country: 'Serbia' },
  { id: 333, name: 'Ukrainian Premier League', country: 'Ukraine' },
  { id: 113, name: 'Allsvenskan', country: 'Sweden' },
  { id: 103, name: 'Eliteserien', country: 'Norway' },
  { id: 307, name: 'Saudi Pro League', country: 'Saudi-Arabia' }
];

const INTERNATIONAL_COMPETITIONS = [
  { id: 1, name: 'FIFA World Cup', country: 'World' },
  { id: 4, name: 'UEFA Euro', country: 'Europe' },
  { id: 9, name: 'Copa America', country: 'South America' },
  { id: 6, name: 'Africa Cup of Nations', country: 'Africa' },
  { id: 7, name: 'CONCACAF Gold Cup', country: 'North America' },
  { id: 5, name: 'UEFA Nations League', country: 'Europe' },
  { id: 8, name: 'Asian Cup', country: 'Asia' },
  { id: 32, name: 'World Cup Qualifiers - Europe', country: 'Europe' },
  { id: 33, name: 'World Cup Qualifiers - South America', country: 'South America' },
  { id: 34, name: 'World Cup Qualifiers - Africa', country: 'Africa' },
  { id: 35, name: 'World Cup Qualifiers - Asia', country: 'Asia' },
  { id: 36, name: 'World Cup Qualifiers - CONCACAF', country: 'North America' },
  { id: 481, name: 'CONCACAF Nations League', country: 'North America' },
  { id: 10, name: 'International Friendlies', country: 'World' }
];

const ALL_LEAGUES = [...CLUB_LEAGUES, ...INTERNATIONAL_COMPETITIONS];

module.exports = {
  CLUB_LEAGUES,
  INTERNATIONAL_COMPETITIONS,
  ALL_LEAGUES
};
