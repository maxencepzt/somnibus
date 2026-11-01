import type { TripPlan, TripRequest } from './types';
import { planTrip } from './planTrip';
import {
  at,
  line,
  metroNetwork,
  network,
  pattern,
  rerNetwork,
  station,
  stationsEastward,
} from '../testing/builders';
import type { Result } from '../shared/result';

const NOW = Date.UTC(2026, 10, 2, 7, 30);

const request = (overrides: Partial<TripRequest> = {}): TripRequest => ({
  lineId: 'M',
  origin: { kind: 'station', stationId: 'm0' },
  destinationId: 'm5',
  wakeStopsBefore: 1,
  ...overrides,
});

const planOf = <E>(result: Result<TripPlan, E>): TripPlan => {
  if (!result.ok) throw new Error(`Plan attendu, erreur reçue : ${JSON.stringify(result.error)}`);
  return result.value;
};

describe('planTrip on a simple metro line', () => {
  const plan = planOf(planTrip(metroNetwork(), request(), NOW));

  it('lists every stop from the origin to the destination', () => {
    expect(plan.stops.map((s) => s.id)).toEqual(['m0', 'm1', 'm2', 'm3', 'm4', 'm5']);
    expect(plan.stops[0]?.name).toBe('m0');
  });

  it('wakes one stop before the destination', () => {
    expect(plan.wakeIndex).toBe(4);
    expect(plan.stops[plan.wakeIndex]?.id).toBe('m4');
    expect(plan.wakeStopsBefore).toBe(1);
  });

  it('accumulates travel times from the origin', () => {
    expect(plan.stops.map((s) => s.secondsFromOrigin)).toEqual([0, 90, 180, 270, 360, 450]);
  });

  it('estimates wake and arrival times from now', () => {
    expect(plan.plannedAt).toBe(NOW);
    expect(plan.estimatedWakeAt).toBe(NOW + 360_000);
    expect(plan.estimatedArrivalAt).toBe(NOW + 450_000);
  });

  it('schedules the safety net after the wake estimate and before the arrival', () => {
    // Marge 20 % de 6 min = 72 s, mais au plus 30 s avant l'arrivée.
    expect(plan.safetyNetAt).toBe(NOW + 420_000);
  });

  it('centres the trigger zone on the wake stop with the metro radius', () => {
    expect(plan.zone.center).toEqual(plan.stops[4]?.position);
    expect(plan.zone.radiusMeters).toBe(400);
  });

  it('carries the line and the headsign so the plan is self-sufficient', () => {
    expect(plan.line).toEqual({
      id: 'M',
      shortName: 'M',
      longName: 'Ligne M',
      mode: 'metro',
      color: '#FFCD00',
      textColor: '#000000',
    });
    expect(plan.headsign).toBe('m7');
  });
});

describe('planTrip direction and wake stop', () => {
  it('deduces the direction from the pattern where the origin precedes the destination', () => {
    const plan = planOf(
      planTrip(
        metroNetwork(),
        request({ origin: { kind: 'station', stationId: 'm6' }, destinationId: 'm1' }),
        NOW,
      ),
    );
    expect(plan.headsign).toBe('m0');
    expect(plan.stops.map((s) => s.id)).toEqual(['m6', 'm5', 'm4', 'm3', 'm2', 'm1']);
  });

  it('wakes three stops before when asked', () => {
    const plan = planOf(planTrip(metroNetwork(), request({ wakeStopsBefore: 3 }), NOW));
    expect(plan.stops[plan.wakeIndex]?.id).toBe('m2');
  });

  it('refuses a setting that would put the wake stop at the origin', () => {
    expect(
      planTrip(metroNetwork(), request({ destinationId: 'm3', wakeStopsBefore: 3 }), NOW),
    ).toEqual({ ok: false, error: { code: 'TOO_FEW_STOPS', maxWakeStopsBefore: 2 } });
  });

  it('refuses a trip of a single stop', () => {
    expect(planTrip(metroNetwork(), request({ destinationId: 'm1' }), NOW)).toEqual({
      ok: false,
      error: { code: 'TOO_FEW_STOPS', maxWakeStopsBefore: 0 },
    });
  });
});

describe('planTrip errors', () => {
  it('rejects an unknown line', () => {
    expect(planTrip(metroNetwork(), request({ lineId: 'Z' }), NOW)).toEqual({
      ok: false,
      error: { code: 'UNKNOWN_LINE', lineId: 'Z' },
    });
  });

  it('rejects an unknown destination', () => {
    expect(planTrip(metroNetwork(), request({ destinationId: 'nowhere' }), NOW)).toEqual({
      ok: false,
      error: { code: 'UNKNOWN_STATION', stationId: 'nowhere' },
    });
  });

  it('rejects an unknown origin station', () => {
    expect(
      planTrip(metroNetwork(), request({ origin: { kind: 'station', stationId: 'x' } }), NOW),
    ).toEqual({ ok: false, error: { code: 'UNKNOWN_STATION', stationId: 'x' } });
  });

  it('rejects stations that the line does not serve', () => {
    const base = metroNetwork();
    const net = network(
      [...Object.values(base.stations), station('elsewhere', at(0, 3_000))],
      base.lines,
    );
    expect(planTrip(net, request({ destinationId: 'elsewhere' }), NOW)).toEqual({
      ok: false,
      error: { code: 'STATION_NOT_ON_LINE', stationId: 'elsewhere' },
    });
    expect(
      planTrip(net, request({ origin: { kind: 'station', stationId: 'elsewhere' } }), NOW),
    ).toEqual({ ok: false, error: { code: 'STATION_NOT_ON_LINE', stationId: 'elsewhere' } });
  });

  it('rejects identical origin and destination', () => {
    expect(
      planTrip(metroNetwork(), request({ origin: { kind: 'station', stationId: 'm5' } }), NOW),
    ).toEqual({ ok: false, error: { code: 'SAME_STATION' } });
  });

  it('finds no route between two branches of the same line', () => {
    expect(
      planTrip(
        rerNetwork(),
        request({ lineId: 'R', origin: { kind: 'station', stationId: 'a1' }, destinationId: 'b2' }),
        NOW,
      ),
    ).toEqual({ ok: false, error: { code: 'NO_ROUTE' } });
  });

  it('reports a station of a pattern that is missing from the network', () => {
    const net = network(stationsEastward(['s0', 's1', 's3'], 700), [
      line({ id: 'G', patterns: [pattern({ id: 'g', stationIds: ['s0', 's1', 'ghost', 's3'] })] }),
    ]);
    expect(
      planTrip(
        net,
        request({ lineId: 'G', origin: { kind: 'station', stationId: 's0' }, destinationId: 's3' }),
        NOW,
      ),
    ).toEqual({ ok: false, error: { code: 'UNKNOWN_STATION', stationId: 'ghost' } });
  });
});

describe('planTrip from a position', () => {
  it('starts from the closest station of the line', () => {
    const plan = planOf(
      planTrip(
        metroNetwork(),
        request({ origin: { kind: 'position', position: at(1_500, 200) } }),
        NOW,
      ),
    );
    expect(plan.stops[0]?.id).toBe('m2');
  });

  it('accepts a station just under 1.5 km away', () => {
    const result = planTrip(
      metroNetwork(),
      request({ origin: { kind: 'position', position: at(0, 1_490) } }),
      NOW,
    );
    expect(result.ok).toBe(true);
  });

  it('asks for the origin when no station of the line is within 1.5 km', () => {
    const result = planTrip(
      metroNetwork(),
      request({ origin: { kind: 'position', position: at(0, 2_000) } }),
      NOW,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('ORIGIN_TOO_FAR');
    expect(result.error).toMatchObject({ distanceMeters: expect.closeTo(2_000, -1) });
  });

  it('reports the same station when the user is already at the destination', () => {
    expect(
      planTrip(
        metroNetwork(),
        request({ origin: { kind: 'position', position: at(3_500, 20) } }),
        NOW,
      ),
    ).toEqual({ ok: false, error: { code: 'SAME_STATION' } });
  });
});

describe('planTrip on a line with branches and express missions', () => {
  const rer = (origin: string, destination: string, wakeStopsBefore: 1 | 2 | 3 = 1) =>
    planOf(
      planTrip(
        rerNetwork(),
        request({
          lineId: 'R',
          origin: { kind: 'station', stationId: origin },
          destinationId: destination,
          wakeStopsBefore,
        }),
        NOW,
      ),
    );

  it('follows the most complete pattern so the wake stop is the earliest possible', () => {
    const plan = rer('r0', 'r5');
    expect(plan.stops.map((s) => s.id)).toEqual(['r0', 'r1', 'r2', 'r3', 'r4', 'r5']);
    expect(plan.stops[plan.wakeIndex]?.id).toBe('r4');
  });

  it('breaks ties between equally complete patterns by trip count', () => {
    expect(rer('r2', 'r5').headsign).toBe('a3');
  });

  it('follows the right branch', () => {
    const plan = rer('r3', 'b2', 2);
    expect(plan.stops.map((s) => s.id)).toEqual(['r3', 'r4', 'r5', 'b1', 'b2']);
    expect(plan.stops[plan.wakeIndex]?.id).toBe('r5');
    expect(plan.headsign).toBe('b2');
  });

  it('uses the RER zone radius', () => {
    expect(rer('r0', 'r5').zone.radiusMeters).toBe(800);
  });

  it('scales times to the fastest frequent mission so the safety net is never late for an express', () => {
    const plan = rer('r0', 'a3');
    const seconds = plan.stops.map((s) => s.secondsFromOrigin);
    // Omnibus : 8 × 150 s = 1 200 s ; direct : 1 020 s.
    expect(seconds[seconds.length - 1]).toBe(1_020);
    expect(seconds[1]).toBe(128);
    for (let i = 1; i < seconds.length; i += 1) {
      expect(seconds[i]).toBeGreaterThan(seconds[i - 1] as number);
    }
    expect(plan.estimatedArrivalAt).toBe(NOW + 1_020_000);
  });

  it('ignores rare express missions when estimating times', () => {
    const net = network(stationsEastward(['s0', 's1', 's2', 's3'], 1_000), [
      line({
        id: 'T',
        mode: 'train',
        patterns: [
          pattern({
            id: 'omni',
            stationIds: ['s0', 's1', 's2', 's3'],
            segmentSeconds: 120,
            tripCount: 100,
          }),
          pattern({ id: 'rare', stationIds: ['s0', 's3'], segmentSeconds: 60, tripCount: 5 }),
        ],
      }),
    ]);
    const plan = planOf(
      planTrip(
        net,
        request({ lineId: 'T', origin: { kind: 'station', stationId: 's0' }, destinationId: 's3' }),
        NOW,
      ),
    );
    expect(plan.stops.map((s) => s.secondsFromOrigin)).toEqual([0, 120, 240, 360]);
  });

  it('ignores a rare mission even when it serves more stations', () => {
    const net = network(stationsEastward(['s0', 's1', 's2', 's3', 's4'], 1_000), [
      line({
        id: 'T',
        mode: 'train',
        patterns: [
          pattern({ id: 'usual', stationIds: ['s0', 's2', 's3', 's4'], tripCount: 100 }),
          pattern({ id: 'rare', stationIds: ['s0', 's1', 's2', 's3', 's4'], tripCount: 3 }),
        ],
      }),
    ]);
    const plan = planOf(
      planTrip(
        net,
        request({ lineId: 'T', origin: { kind: 'station', stationId: 's0' }, destinationId: 's4' }),
        NOW,
      ),
    );
    expect(plan.stops.map((s) => s.id)).toEqual(['s0', 's2', 's3', 's4']);
  });

  it('accumulates the times of a mission that skips stations', () => {
    const net = network(stationsEastward(['s0', 's1', 's2', 's3', 's4', 's5'], 1_000), [
      line({
        id: 'D',
        mode: 'rer',
        patterns: [
          pattern({
            id: 'direct',
            stationIds: ['s0', 's2', 's4', 's5'],
            segmentSeconds: [200, 300, 100],
          }),
        ],
      }),
    ]);
    const plan = planOf(
      planTrip(
        net,
        request({ lineId: 'D', origin: { kind: 'station', stationId: 's0' }, destinationId: 's5' }),
        NOW,
      ),
    );
    expect(plan.stops.map((s) => [s.id, s.secondsFromOrigin])).toEqual([
      ['s0', 0],
      ['s2', 200],
      ['s4', 500],
      ['s5', 600],
    ]);
    expect(plan.stops[plan.wakeIndex]?.id).toBe('s4');
  });

  it('estimates a missing or invalid segment time from the distance', () => {
    const net = network(stationsEastward(['s0', 's1', 's2'], 800), [
      line({
        id: 'B',
        patterns: [
          pattern({ id: 'broken', stationIds: ['s0', 's1', 's2'], segmentSeconds: [Number.NaN] }),
        ],
      }),
    ]);
    const plan = planOf(
      planTrip(
        net,
        request({ lineId: 'B', origin: { kind: 'station', stationId: 's0' }, destinationId: 's2' }),
        NOW,
      ),
    );
    // 800 m à 8 m/s en métro.
    expect(plan.stops.map((s) => s.secondsFromOrigin)).toEqual([0, 100, 200]);
  });
});
