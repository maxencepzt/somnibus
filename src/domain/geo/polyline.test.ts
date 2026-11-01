import { offsetPoint } from './distance';
import { locateOnPolyline, reachedIndexOnPolyline } from './polyline';

const ORIGIN = { lat: 48.85, lon: 2.35 };
// Quatre stations espacées de 1 km vers l'est, puis une cinquième au nord (virage).
const STOPS = [
  ORIGIN,
  offsetPoint(ORIGIN, 1_000, 0),
  offsetPoint(ORIGIN, 2_000, 0),
  offsetPoint(ORIGIN, 3_000, 0),
  offsetPoint(ORIGIN, 3_000, 1_000),
];

describe('locateOnPolyline', () => {
  it('returns null for an empty polyline', () => {
    expect(locateOnPolyline([], ORIGIN)).toBeNull();
  });

  it('locates a point on a single-station polyline at index 0', () => {
    const located = locateOnPolyline([ORIGIN], offsetPoint(ORIGIN, 0, 50));
    expect(located).toMatchObject({ segmentIndex: 0, t: 0, index: 0 });
    expect(located?.distanceMeters).toBeCloseTo(50, 0);
  });

  it('gives a fractional index between two stations', () => {
    const located = locateOnPolyline(STOPS, offsetPoint(ORIGIN, 1_250, 30));
    expect(located?.segmentIndex).toBe(1);
    expect(located?.index).toBeCloseTo(1.25, 2);
    expect(located?.distanceMeters).toBeCloseTo(30, 0);
  });

  it('follows a turn in the line', () => {
    const located = locateOnPolyline(STOPS, offsetPoint(ORIGIN, 3_020, 600));
    expect(located?.segmentIndex).toBe(3);
    expect(located?.index).toBeCloseTo(3.6, 2);
  });

  it('never looks at segments before the starting index', () => {
    const located = locateOnPolyline(STOPS, offsetPoint(ORIGIN, 500, 0), 2);
    expect(located?.segmentIndex).toBe(2);
    expect(located?.t).toBe(0);
    expect(located?.index).toBe(2);
  });

  it('clamps a starting index beyond the last station', () => {
    const located = locateOnPolyline(STOPS, offsetPoint(ORIGIN, 3_000, 1_000), 9);
    expect(located?.index).toBe(4);
  });
});

describe('reachedIndexOnPolyline', () => {
  it('counts the station at the start of the current segment as reached', () => {
    expect(reachedIndexOnPolyline(STOPS, offsetPoint(ORIGIN, 1_500, 0))).toBe(1);
  });

  it('counts the next station as reached once within the arrival radius', () => {
    expect(
      reachedIndexOnPolyline(STOPS, offsetPoint(ORIGIN, 1_900, 0), { arrivalRadiusMeters: 150 }),
    ).toBe(2);
  });

  it('never goes back before the starting index', () => {
    expect(reachedIndexOnPolyline(STOPS, ORIGIN, { fromIndex: 3 })).toBe(3);
  });

  it('returns the starting index for an empty polyline', () => {
    expect(reachedIndexOnPolyline([], ORIGIN, { fromIndex: 0 })).toBe(0);
  });

  it('reaches the last station when the point is past the end of the line', () => {
    expect(reachedIndexOnPolyline(STOPS, offsetPoint(ORIGIN, 3_000, 1_500))).toBe(4);
  });
});
