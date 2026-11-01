import { EARTH_RADIUS_METERS, haversineMeters, offsetPoint } from './distance';

const NATION = { lat: 48.848, lon: 2.3959 };
const LA_DEFENSE = { lat: 48.8918, lon: 2.2378 };

describe('haversineMeters', () => {
  it('returns zero for the same point', () => {
    expect(haversineMeters(NATION, NATION)).toBe(0);
  });

  it('measures the distance between two Paris stations within a few meters', () => {
    // Nation → La Défense ≈ 12,49 km à vol d'oiseau.
    expect(haversineMeters(NATION, LA_DEFENSE)).toBeGreaterThan(12_400);
    expect(haversineMeters(NATION, LA_DEFENSE)).toBeLessThan(12_600);
  });

  it('is symmetric', () => {
    expect(haversineMeters(NATION, LA_DEFENSE)).toBeCloseTo(haversineMeters(LA_DEFENSE, NATION), 6);
  });

  it('measures one degree of latitude as about 111 km', () => {
    const d = haversineMeters({ lat: 48, lon: 2 }, { lat: 49, lon: 2 });
    expect(d).toBeCloseTo((Math.PI / 180) * EARTH_RADIUS_METERS, 3);
  });
});

describe('offsetPoint', () => {
  it('moves a point east by the requested distance', () => {
    const moved = offsetPoint(NATION, 1_000, 0);
    expect(haversineMeters(NATION, moved)).toBeCloseTo(1_000, 0);
    expect(moved.lat).toBeCloseTo(NATION.lat, 9);
    expect(moved.lon).toBeGreaterThan(NATION.lon);
  });

  it('moves a point north by the requested distance', () => {
    const moved = offsetPoint(NATION, 0, 500);
    expect(haversineMeters(NATION, moved)).toBeCloseTo(500, 0);
    expect(moved.lat).toBeGreaterThan(NATION.lat);
  });
});
