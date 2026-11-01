import { parseGtfsTime } from './time';

describe('parseGtfsTime', () => {
  it.each([
    ['00:00:00', 0],
    ['08:01:30', 8 * 3600 + 90],
    ['9:05:00', 9 * 3600 + 300],
    ['24:50:00', 24 * 3600 + 50 * 60],
    ['25:10:00', 25 * 3600 + 10 * 60],
    [' 07:00:00 ', 7 * 3600],
  ])('parses %p as seconds since service day start', (text, seconds) => {
    expect(parseGtfsTime(text)).toBe(seconds);
  });

  it.each(['', '7:00', '07:60:00', '07:00:61', 'abc', undefined])(
    'returns null for missing or invalid %p',
    (text) => {
      expect(parseGtfsTime(text)).toBeNull();
    },
  );
});
