import { samplePlan, sampleProgram, sampleStatus } from '../native/testing';

import { positionAt, SimulatedTripTracker } from './SimulatedTripTracker';

describe('positionAt', () => {
  const stops = samplePlan.stops;

  it('starts at the origin and ends at the destination', () => {
    expect(positionAt(stops, -5)).toEqual(stops[0]?.position);
    expect(positionAt(stops, 99_999)).toEqual(stops[2]?.position);
  });

  it('interpolates between consecutive stops', () => {
    const halfway = positionAt(stops, 750);
    expect(halfway.lat).toBeCloseTo((48.848 + 48.888) / 2, 5);
    expect(halfway.lon).toBeCloseTo((2.396 + 2.25) / 2, 5);
  });
});

describe('SimulatedTripTracker', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('replays the trip at accelerated speed, drops some fixes, then stops', async () => {
    let now = 0;
    const tracker = new SimulatedTripTracker({
      speedFactor: 100,
      intervalMs: 1000,
      accuracyMeters: 300,
      dropEvery: 3,
      now: () => now,
    });
    const fixes: number[] = [];
    tracker.onFix((fix) => fixes.push(fix.position.lat));
    await tracker.start({
      sessionId: 's',
      plan: samplePlan,
      program: sampleProgram,
      status: sampleStatus,
    });

    for (let i = 0; i < 30; i += 1) {
      now += 1000;
      jest.advanceTimersByTime(1000);
    }

    // 1620 s de trajet à x100 ≈ 16 s, +60 s simulées de marge, une position sur trois perdue.
    expect(fixes.length).toBeGreaterThan(8);
    expect(fixes.length).toBeLessThan(15);
    expect(fixes[fixes.length - 1]).toBeCloseTo(48.892, 2);

    const count = fixes.length;
    now += 60_000;
    jest.advanceTimersByTime(60_000);
    expect(fixes).toHaveLength(count);
    await expect(tracker.restore()).resolves.toBeNull();
  });
});
