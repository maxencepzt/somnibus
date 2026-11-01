import { at, line, metroNetwork, network, pattern, station } from '../testing/builders';
import { MAX_ORIGIN_DISTANCE_METERS, resolveOrigin } from './origin';

describe('resolveOrigin', () => {
  it('picks the closest station of the line with its distance', () => {
    expect(resolveOrigin(metroNetwork(), 'M', at(1_500, 200))).toEqual({
      ok: true,
      value: { stationId: 'm2', distanceMeters: 224 },
    });
  });

  it('accepts a station up to 1.5 km away', () => {
    const result = resolveOrigin(metroNetwork(), 'M', at(0, MAX_ORIGIN_DISTANCE_METERS - 10));
    expect(result.ok).toBe(true);
  });

  it('asks for the origin when the closest station is too far', () => {
    expect(resolveOrigin(metroNetwork(), 'M', at(0, 2_000))).toEqual({
      ok: false,
      error: { code: 'ORIGIN_TOO_FAR', distanceMeters: 2_000 },
    });
  });

  it('reports an unknown line or a line without known station', () => {
    expect(resolveOrigin(metroNetwork(), 'Z', at(0))).toEqual({
      ok: false,
      error: { code: 'NO_STATION' },
    });
    const empty = network(
      [station('d', at(0))],
      [line({ id: 'G', patterns: [pattern({ id: 'g', stationIds: ['ghost'] })] })],
    );
    expect(resolveOrigin(empty, 'G', at(0))).toEqual({ ok: false, error: { code: 'NO_STATION' } });
  });
});
