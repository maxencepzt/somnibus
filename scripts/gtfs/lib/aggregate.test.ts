import {
  collapseStops,
  FALLBACK_SEGMENT_SECONDS,
  MIN_SEGMENT_SECONDS,
  PatternAggregator,
  type TripStop,
} from './aggregate';

const stop = (stationId: string, sequence: number, arrival: number | null, departure = arrival) =>
  ({ stationId, sequence, arrival, departure }) satisfies TripStop;

const names: Record<string, string> = { A: 'Alpha', B: 'Bravo', C: 'Charlie' };
const nameOf = (id: string) => names[id] ?? id;

describe('collapseStops', () => {
  it('sorts by stop_sequence', () => {
    expect(collapseStops([stop('B', 2, 60), stop('A', 1, 0)])).toEqual({
      stationIds: ['A', 'B'],
      arrivals: [0, 60],
    });
  });

  it('merges consecutive quays of the same station and keeps the first known arrival', () => {
    expect(
      collapseStops([
        stop('A', 1, null, null),
        stop('A', 2, 30),
        stop('A', 3, 40),
        stop('B', 4, 90),
      ]),
    ).toEqual({ stationIds: ['A', 'B'], arrivals: [30, 90] });
  });

  it('falls back to the departure time when the arrival is missing', () => {
    expect(collapseStops([stop('A', 1, null, 10), stop('B', 2, 70)]).arrivals).toEqual([10, 70]);
  });
});

describe('PatternAggregator', () => {
  const trip = (
    stops: TripStop[],
    headsign = 'Charlie',
    directionId: 0 | 1 = 0,
    routeId = 'R',
  ) => ({
    routeId,
    directionId,
    headsign,
    stops,
  });

  it('deduplicates trips with the same stations and takes the median per segment', () => {
    const agg = new PatternAggregator();
    agg.add(trip([stop('A', 1, 0), stop('B', 2, 60), stop('C', 3, 150)]));
    agg.add(trip([stop('A', 1, 1000), stop('B', 2, 1060), stop('C', 3, 1150)]));
    agg.add(trip([stop('A', 1, 2000), stop('B', 2, 2120), stop('C', 3, 2180)], 'Charlie bis'));
    expect(agg.build(nameOf).get('R')).toEqual([
      {
        id: 'R:0:0',
        directionId: 0,
        headsign: 'Charlie',
        stationIds: ['A', 'B', 'C'],
        segmentSeconds: [60, 90],
        tripCount: 3,
      },
    ]);
  });

  it('keeps distinct patterns per direction and skip-stop mission, sorted by weight', () => {
    const agg = new PatternAggregator();
    agg.add(trip([stop('A', 1, 0), stop('C', 2, 100)], 'Express'));
    agg.add(trip([stop('A', 1, 0), stop('B', 2, 50), stop('C', 3, 110)]));
    agg.add(trip([stop('A', 1, 0), stop('B', 2, 50), stop('C', 3, 110)]));
    agg.add(trip([stop('C', 1, 0), stop('B', 2, 60), stop('A', 3, 120)], 'Alpha', 1));
    agg.add(trip([stop('A', 1, 0), stop('B', 2, 70)], 'Bravo', 0, 'OTHER'));
    const patterns = agg.build(nameOf);
    expect(patterns.get('R')?.map((p) => [p.id, p.stationIds.join(''), p.tripCount])).toEqual([
      ['R:0:0', 'ABC', 2],
      ['R:0:1', 'AC', 1],
      ['R:1:0', 'CBA', 1],
    ]);
    expect(patterns.get('OTHER')?.[0]?.id).toBe('OTHER:0:0');
  });

  it('breaks ties between equally frequent patterns by station sequence', () => {
    const agg = new PatternAggregator();
    agg.add(trip([stop('B', 1, 0), stop('C', 2, 60)]));
    agg.add(trip([stop('A', 1, 0), stop('C', 2, 60)]));
    agg.add(trip([stop('B', 1, 0), stop('C', 2, 60)]));
    agg.add(trip([stop('A', 1, 0), stop('C', 2, 60)]));
    expect(
      agg
        .build(nameOf)
        .get('R')
        ?.map((p) => p.stationIds[0]),
    ).toEqual(['A', 'B']);
  });

  it('handles times after midnight', () => {
    const agg = new PatternAggregator();
    agg.add(trip([stop('A', 1, 24 * 3600 + 50 * 60), stop('B', 2, 25 * 3600 + 10 * 60)]));
    expect(agg.build(nameOf).get('R')?.[0]?.segmentSeconds).toEqual([1200]);
  });

  it('picks the most frequent headsign, alphabetically on ties, or the last station name', () => {
    const agg = new PatternAggregator();
    agg.add(trip([stop('A', 1, 0), stop('B', 2, 60)], 'Zulu'));
    agg.add(trip([stop('A', 1, 0), stop('B', 2, 60)], 'Bravo'));
    agg.add(trip([stop('B', 1, 0), stop('C', 2, 60)], ''));
    const patterns = agg.build(nameOf).get('R') ?? [];
    expect(patterns.map((p) => p.headsign)).toEqual(['Bravo', 'Charlie']);
  });

  it('clamps tiny medians, uses a fallback for unknown times and ignores negative gaps', () => {
    const agg = new PatternAggregator();
    agg.add(trip([stop('A', 1, 0), stop('B', 2, 0), stop('C', 3, null, null)]));
    agg.add(trip([stop('A', 1, 100), stop('B', 2, 50), stop('C', 3, null, null)]));
    expect(agg.build(nameOf).get('R')?.[0]?.segmentSeconds).toEqual([
      MIN_SEGMENT_SECONDS,
      FALLBACK_SEGMENT_SECONDS,
    ]);
    expect(agg.stats).toEqual({
      shortTrips: 0,
      negativeSegments: 1,
      fallbackSegments: 1,
      clampedSegments: 1,
    });
  });

  it('ignores trips serving fewer than two stations', () => {
    const agg = new PatternAggregator();
    agg.add(trip([stop('A', 1, 0), stop('A', 2, 60)]));
    agg.add(trip([]));
    expect(agg.build(nameOf).size).toBe(0);
    expect(agg.stats.shortTrips).toBe(2);
  });
});
