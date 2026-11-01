import { haversineMeters, offsetPoint } from './distance';
import { projectOnSegment } from './projection';

const A = { lat: 48.85, lon: 2.35 };
const B = offsetPoint(A, 1_000, 0);

describe('projectOnSegment', () => {
  it('projects a point beside the middle of the segment onto the middle', () => {
    const p = offsetPoint(A, 500, 100);
    const projection = projectOnSegment(p, A, B);
    expect(projection.t).toBeCloseTo(0.5, 2);
    expect(projection.distanceMeters).toBeCloseTo(100, 0);
    expect(haversineMeters(projection.point, offsetPoint(A, 500, 0))).toBeLessThan(1);
  });

  it('clamps to the start when the point lies before the segment', () => {
    const p = offsetPoint(A, -300, 0);
    const projection = projectOnSegment(p, A, B);
    expect(projection.t).toBe(0);
    expect(projection.distanceMeters).toBeCloseTo(300, 0);
  });

  it('clamps to the end when the point lies beyond the segment', () => {
    const p = offsetPoint(A, 1_400, 0);
    const projection = projectOnSegment(p, A, B);
    expect(projection.t).toBe(1);
    expect(projection.distanceMeters).toBeCloseTo(400, 0);
  });

  it('handles a degenerate segment whose ends coincide', () => {
    const p = offsetPoint(A, 0, 200);
    const projection = projectOnSegment(p, A, A);
    expect(projection.t).toBe(0);
    expect(projection.point).toEqual(A);
    expect(projection.distanceMeters).toBeCloseTo(200, 0);
  });
});
