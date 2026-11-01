import { classifyRoute, DEFAULT_MODES, parseModes } from './modes';

describe('classifyRoute', () => {
  it.each([
    ['0', 'T3a', 'tram'],
    ['1', '1', 'metro'],
    ['3', '42', 'bus'],
    ['2', 'A', 'rer'],
    ['2', 'E', 'rer'],
    ['2', 'P', 'train'],
    ['2', 'TER', 'train'],
    ['2', '', 'train'],
    ['900', 'T1', 'tram'],
    ['401', '14', 'metro'],
    ['109', 'C', 'rer'],
    ['700', '91', 'bus'],
    ['11', '', 'bus'],
  ] as const)('maps route_type %s (%s) to %s', (type, short, mode) => {
    expect(classifyRoute({ routeType: type, shortName: short })).toBe(mode);
  });

  it('only looks at the short name to tell a RER from a train', () => {
    expect(classifyRoute({ routeType: '2', shortName: 'B ' })).toBe('rer');
    expect(classifyRoute({ routeType: '2', shortName: 'RER D' })).toBe('train');
    expect(classifyRoute({ routeType: '2', shortName: 'T4' })).toBe('train');
    expect(classifyRoute({ routeType: '0', shortName: 'T4' })).toBe('tram');
  });

  it.each(['7', '1400', '6', '4', '5', 'x', ''])('ignores route_type %p', (type) => {
    expect(classifyRoute({ routeType: type, shortName: '' })).toBeNull();
  });
});

describe('parseModes', () => {
  it('defaults to metro, rer, train and tram', () => {
    expect(parseModes(undefined)).toEqual({ ok: true, value: DEFAULT_MODES });
    expect(DEFAULT_MODES).toEqual(['metro', 'rer', 'train', 'tram']);
  });

  it('parses a comma separated list', () => {
    expect(parseModes('bus, metro')).toEqual({ ok: true, value: ['metro', 'bus'] });
  });

  it('rejects an unknown mode', () => {
    expect(parseModes('metro,ferry')).toEqual({
      ok: false,
      error: 'mode inconnu "ferry" (attendus : metro, rer, train, tram, bus)',
    });
  });
});
