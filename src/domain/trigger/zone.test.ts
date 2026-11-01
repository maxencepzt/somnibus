import {
  ZONE_BASE_RADIUS_METERS,
  ZONE_MAX_RADIUS_METERS,
  ZONE_MIN_RADIUS_METERS,
  zoneRadiusMeters,
} from './zone';

describe('zoneRadiusMeters', () => {
  it('uses about 400 m in the metro with a usual interstation', () => {
    expect(zoneRadiusMeters('metro', 700)).toBe(400);
  });

  it('uses about 800 m on the RER and trains with a usual interstation', () => {
    expect(zoneRadiusMeters('rer', 2_500)).toBe(800);
    expect(zoneRadiusMeters('train', 2_500)).toBe(800);
  });

  it('shrinks so the zone does not swallow the previous station on short interstations', () => {
    expect(zoneRadiusMeters('metro', 400)).toBe(320);
    expect(zoneRadiusMeters('rer', 600)).toBe(480);
  });

  it('never goes below the minimum radius', () => {
    expect(zoneRadiusMeters('metro', 100)).toBe(ZONE_MIN_RADIUS_METERS);
  });

  it('grows with very long interstations, up to the maximum', () => {
    expect(zoneRadiusMeters('rer', 4_000)).toBe(1_200);
    expect(zoneRadiusMeters('train', 20_000)).toBe(ZONE_MAX_RADIUS_METERS);
  });

  it('falls back to the mode radius when the interstation is unknown', () => {
    expect(zoneRadiusMeters('tram', 0)).toBe(ZONE_BASE_RADIUS_METERS.tram);
    expect(zoneRadiusMeters('bus', Number.NaN)).toBe(ZONE_BASE_RADIUS_METERS.bus);
  });
});
