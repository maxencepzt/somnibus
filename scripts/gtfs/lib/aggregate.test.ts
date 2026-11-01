import {
  collapseStops,
  DEFAULT_MIN_TRIPS,
  FALLBACK_SEGMENT_SECONDS,
  MIN_SEGMENT_SECONDS,
  PatternAggregator,
  type TripStop,
} from './aggregate';

const stop = (stationId: string, sequence: number, arrival: number | null, departure = arrival) =>
  ({ stationId, sequence, arrival, departure }) satisfies TripStop;

const names: Record<string, string> = { A: 'Alpha', B: 'Bravo', C: 'Charlie', D: 'Delta' };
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
  it('keeps patterns of at least two trips by default', () => {
    expect(DEFAULT_MIN_TRIPS).toBe(2);
  });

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
    expect(agg.build({ stationName: nameOf, minTrips: 1 }).get('R')).toEqual([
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
    const patterns = agg.build({ stationName: nameOf, minTrips: 1 });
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
        .build({ stationName: nameOf, minTrips: 1 })
        .get('R')
        ?.map((p) => p.stationIds[0]),
    ).toEqual(['A', 'B']);
  });

  it('handles times after midnight', () => {
    const agg = new PatternAggregator();
    agg.add(trip([stop('A', 1, 24 * 3600 + 50 * 60), stop('B', 2, 25 * 3600 + 10 * 60)]));
    expect(agg.build({ stationName: nameOf, minTrips: 1 }).get('R')?.[0]?.segmentSeconds).toEqual([
      1200,
    ]);
  });

  it('picks the most frequent headsign, alphabetically on ties', () => {
    const agg = new PatternAggregator();
    agg.add(trip([stop('A', 1, 0), stop('B', 2, 60)], 'Bravo bis'));
    agg.add(trip([stop('A', 1, 0), stop('B', 2, 60)], 'Bravo'));
    expect(agg.build({ stationName: nameOf, minTrips: 1 }).get('R')?.[0]?.headsign).toBe('Bravo');
    expect(agg.stats.terminusHeadsigns).toBe(0);
  });

  it.each([
    ['', 'Charlie'],
    ['KOHL', 'Charlie'],
    ['charlie', 'charlie'],
    ['Bravo (Centre)', 'Bravo (Centre)'],
    ['Charl', 'Charlie'],
  ])('uses the terminus when headsign %p names no station', (headsign, expected) => {
    const agg = new PatternAggregator();
    agg.add(trip([stop('B', 1, 0), stop('C', 2, 60)], headsign));
    expect(agg.build({ stationName: nameOf, minTrips: 1 }).get('R')?.[0]?.headsign).toBe(expected);
  });

  it('clamps tiny medians, uses a fallback for unknown times and ignores negative gaps', () => {
    const agg = new PatternAggregator();
    agg.add(trip([stop('A', 1, 0), stop('B', 2, 0), stop('C', 3, null, null)]));
    agg.add(trip([stop('A', 1, 100), stop('B', 2, 50), stop('C', 3, null, null)]));
    expect(agg.build({ stationName: nameOf, minTrips: 1 }).get('R')?.[0]?.segmentSeconds).toEqual([
      MIN_SEGMENT_SECONDS,
      FALLBACK_SEGMENT_SECONDS,
    ]);
    expect(agg.stats).toMatchObject({
      aggregatedTrips: 2,
      negativeSegments: 1,
      fallbackSegments: 1,
      clampedSegments: 1,
    });
  });

  it('ignores trips serving fewer than two stations', () => {
    const agg = new PatternAggregator();
    expect(agg.add(trip([stop('A', 1, 0), stop('A', 2, 60)]))).toBe(false);
    expect(agg.add(trip([]))).toBe(false);
    expect(agg.build({ stationName: nameOf, minTrips: 1 }).size).toBe(0);
    expect(agg.stats).toMatchObject({ shortTrips: 2, aggregatedTrips: 0 });
  });

  it('drops looping trips (A B C B D)', () => {
    const agg = new PatternAggregator();
    const loop = [
      stop('A', 1, 0),
      stop('B', 2, 60),
      stop('C', 3, 120),
      stop('B', 4, 180),
      stop('D', 5, 240),
    ];
    expect(agg.add(trip(loop))).toBe(false);
    expect(agg.add(trip([stop('A', 1, 0), stop('B', 2, 60)]))).toBe(true);
    expect(agg.stats).toMatchObject({ loopTrips: 1, aggregatedTrips: 1 });
  });

  it('ignores implausible gaps and drops a pattern left without any plausible time', () => {
    const agg = new PatternAggregator();
    agg.add(trip([stop('A', 1, 0), stop('B', 2, 60)]));
    agg.add(trip([stop('A', 1, 0), stop('B', 2, 8000)]));
    agg.add(trip([stop('C', 1, 0), stop('D', 2, 7201)], 'Delta', 1));
    agg.add(trip([stop('C', 1, 0), stop('D', 2, null, null)], 'Delta', 1));
    const patterns = agg.build({ stationName: nameOf, minTrips: 1 }).get('R') ?? [];
    expect(patterns.map((p) => [p.stationIds.join(''), p.segmentSeconds])).toEqual([['AB', [60]]]);
    expect(agg.stats).toMatchObject({ longObservations: 2, longSegmentPatterns: 1 });
  });

  it('drops rare patterns but always keeps the most frequent one of each direction', () => {
    const agg = new PatternAggregator();
    for (let i = 0; i < 3; i++)
      agg.add(trip([stop('A', 1, 0), stop('B', 2, 60), stop('C', 3, 120)]));
    agg.add(trip([stop('A', 1, 0), stop('C', 2, 100)]));
    agg.add(trip([stop('B', 1, 0), stop('C', 2, 60)]));
    agg.add(trip([stop('C', 1, 0), stop('A', 2, 100)], 'Alpha', 1));
    const patterns = agg.build({ stationName: nameOf, minTrips: 2 }).get('R') ?? [];
    expect(patterns.map((p) => [p.id, p.stationIds.join(''), p.tripCount])).toEqual([
      ['R:0:0', 'ABC', 3],
      ['R:1:0', 'CA', 1],
    ]);
    expect(agg.stats).toMatchObject({ rarePatterns: 2, rarePatternTrips: 2 });
  });
});
