const { normalizeTimeZone } = require('../timeZone');
const cacheKeys = require('../cacheKeys');

test('date caches separate visitors in different time zones', () => {
  const date = '2026-11-13';
  expect(cacheKeys.matchesByDate(date, 'America/New_York')).not.toBe(cacheKeys.matchesByDate(date));
  expect(cacheKeys.matchesByDate(date, 'Asia/Tokyo')).not.toBe(cacheKeys.matchesByDate(date, 'America/New_York'));
  expect(cacheKeys.matchesByDate(date, normalizeTimeZone('UTC'))).toBe(cacheKeys.matchesByDate(date));
});
