import {
  at,
  lineOf,
  line,
  METRO_IDS,
  metroNetwork,
  network,
  pattern,
  rerNetwork,
  stationsEastward,
} from '../testing/builders';
import {
  findLine,
  lineServesStation,
  lineStations,
  lineStationIds,
  nearestLineStation,
  patternsServing,
} from './queries';

describe('findLine', () => {
  it('finds a line by id', () => {
    expect(findLine(metroNetwork(), 'M')?.id).toBe('M');
  });

  it('returns undefined for an unknown line', () => {
    expect(findLine(metroNetwork(), 'nope')).toBeUndefined();
  });
});

describe('lineStationIds', () => {
  it('lists the stations of a simple line in travel order for each direction', () => {
    const metro = lineOf(metroNetwork(), 'M');
    expect(lineStationIds(metro, 0)).toEqual(['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7']);
    expect(lineStationIds(metro, 1)).toEqual(['m7', 'm6', 'm5', 'm4', 'm3', 'm2', 'm1', 'm0']);
  });

  it('merges branches and missions that skip stations into one ordered list', () => {
    const rer = lineOf(rerNetwork(), 'R');
    const ids = lineStationIds(rer, 0);
    expect(ids).toHaveLength(11);
    expect(ids.slice(0, 6)).toEqual(['r0', 'r1', 'r2', 'r3', 'r4', 'r5']);
    // La branche la plus fréquentée vient en premier, puis l'autre.
    expect(ids.slice(6)).toEqual(['a1', 'a2', 'a3', 'b1', 'b2']);
  });

  it('keeps every pattern order when a skipped station is only served by a minor mission', () => {
    const minor = line({
      id: 'X',
      patterns: [
        pattern({ id: 'major', stationIds: ['s0', 's2', 's3'], tripCount: 100 }),
        pattern({ id: 'minor', stationIds: ['s0', 's1', 's2'], tripCount: 5 }),
      ],
    });
    expect(lineStationIds(minor, 0)).toEqual(['s0', 's1', 's2', 's3']);
  });

  it('survives inconsistent patterns that would form a cycle', () => {
    const cyclic = line({
      id: 'C',
      patterns: [
        pattern({ id: 'p1', stationIds: ['a', 'b', 'c'] }),
        pattern({ id: 'p2', stationIds: ['c', 'a'] }),
      ],
    });
    expect([...lineStationIds(cyclic, 0)].sort()).toEqual(['a', 'b', 'c']);
  });

  it('returns an empty list for a direction without patterns', () => {
    const oneWay = line({ id: 'O', patterns: [pattern({ id: 'p', stationIds: ['a', 'b'] })] });
    expect(lineStationIds(oneWay, 1)).toEqual([]);
  });
});

describe('lineStations', () => {
  it('lists a two-way line once, in the order of direction 0', () => {
    expect(lineStations(lineOf(metroNetwork(), 'M'))).toEqual(METRO_IDS);
  });

  it('includes stations served in one direction only', () => {
    const oneWay = line({
      id: 'C',
      patterns: [
        pattern({ id: 'out', stationIds: ['a', 'b', 'c', 'd'], tripCount: 60 }),
        pattern({ id: 'back', stationIds: ['d', 'x', 'b', 'a'], directionId: 1, tripCount: 40 }),
      ],
    });
    expect(lineStations(oneWay)).toEqual(['a', 'b', 'c', 'x', 'd']);
  });

  it('lists every station of a one-way loop described only in direction 1', () => {
    const loop = line({
      id: '7bis',
      patterns: [
        pattern({
          id: 'loop',
          stationIds: ['l0', 'l1', 'l2', 'l3', 'l1', 'l0'],
          directionId: 1,
        }),
      ],
    });
    expect([...lineStations(loop)].sort()).toEqual(['l0', 'l1', 'l2', 'l3']);
  });
});

describe('lineServesStation', () => {
  it('tells whether any pattern of the line serves a station', () => {
    const rer = lineOf(rerNetwork(), 'R');
    expect(lineServesStation(rer, 'b2')).toBe(true);
    expect(lineServesStation(rer, 'm1')).toBe(false);
  });
});

describe('patternsServing', () => {
  it('keeps only patterns where the origin comes before the destination', () => {
    const rer = lineOf(rerNetwork(), 'R');
    expect(patternsServing(rer, 'r2', 'a2').map((p) => p.id)).toEqual(['R-omniA', 'R-directA']);
    expect(patternsServing(rer, 'a2', 'r2').map((p) => p.id)).toEqual(['R-omniA-r', 'R-directA-r']);
  });

  it('excludes missions that skip the origin or the destination', () => {
    const rer = lineOf(rerNetwork(), 'R');
    expect(patternsServing(rer, 'r1', 'r4').map((p) => p.id)).toEqual(['R-omniA', 'R-omniB']);
  });

  it('finds nothing between two different branches', () => {
    const rer = lineOf(rerNetwork(), 'R');
    expect(patternsServing(rer, 'a1', 'b1')).toEqual([]);
  });
});

describe('nearestLineStation', () => {
  it('returns the closest station of the line with its distance', () => {
    const net = metroNetwork();
    const nearest = nearestLineStation(net, lineOf(net, 'M'), at(1_500, 100));
    expect(nearest?.station.id).toBe('m2');
    expect(nearest?.distanceMeters).toBeCloseTo(Math.hypot(100, 100), -1);
  });

  it('ignores stations of other lines', () => {
    const stations = [
      ...stationsEastward(['a', 'b'], 1_000),
      ...stationsEastward(['z'], 0, at(0, 50)),
    ];
    const net = network(stations, [
      line({ id: 'L1', patterns: [pattern({ id: 'p', stationIds: ['a', 'b'] })] }),
      line({ id: 'L2', patterns: [pattern({ id: 'q', stationIds: ['z', 'b'] })] }),
    ]);
    expect(nearestLineStation(net, lineOf(net, 'L1'), at(0, 60))?.station.id).toBe('a');
  });

  it('skips stations missing from the network and returns null when none is usable', () => {
    const net = network(
      [],
      [line({ id: 'G', patterns: [pattern({ id: 'g', stationIds: ['ghost'] })] })],
    );
    expect(nearestLineStation(net, lineOf(net, 'G'), at(0))).toBeNull();
  });
});
