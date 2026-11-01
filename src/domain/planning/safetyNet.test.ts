import {
  SAFETY_NET_LEAD_BEFORE_ARRIVAL_MS,
  SAFETY_NET_MAX_MARGIN_MS,
  SAFETY_NET_MIN_MARGIN_MS,
  computeSafetyNetAt,
  recomputeSafetyNetAt,
} from './safetyNet';
import { planTrip } from './planTrip';
import { metroNetwork } from '../testing/builders';

const NOW = 1_000_000;
const min = 60_000;

describe('computeSafetyNetAt', () => {
  it('adds a margin proportional to the travel time to the wake stop', () => {
    // 20 min jusqu'au réveil → marge de 20 % = 4 min, arrivée bien plus tard.
    const at = computeSafetyNetAt({ now: NOW, wakeAt: NOW + 20 * min, arrivalAt: NOW + 40 * min });
    expect(at).toBe(NOW + 24 * min);
  });

  it('never uses a margin below the floor', () => {
    const at = computeSafetyNetAt({ now: NOW, wakeAt: NOW + 2 * min, arrivalAt: NOW + 10 * min });
    expect(at).toBe(NOW + 2 * min + SAFETY_NET_MIN_MARGIN_MS);
  });

  it('never uses a margin above the ceiling', () => {
    const at = computeSafetyNetAt({ now: NOW, wakeAt: NOW + 60 * min, arrivalAt: NOW + 90 * min });
    expect(at).toBe(NOW + 60 * min + SAFETY_NET_MAX_MARGIN_MS);
  });

  it('fires before the estimated arrival at the destination', () => {
    const at = computeSafetyNetAt({ now: NOW, wakeAt: NOW + 6 * min, arrivalAt: NOW + 7 * min });
    expect(at).toBe(NOW + 7 * min - SAFETY_NET_LEAD_BEFORE_ARRIVAL_MS);
  });

  it('never fires before the estimated wake time even when the last stop is very short', () => {
    const at = computeSafetyNetAt({
      now: NOW,
      wakeAt: NOW + 6 * min,
      arrivalAt: NOW + 6 * min + 10_000,
    });
    expect(at).toBe(NOW + 6 * min);
  });

  it('never fires in the past', () => {
    const at = computeSafetyNetAt({ now: NOW, wakeAt: NOW - min, arrivalAt: NOW - 30_000 });
    expect(at).toBe(NOW);
  });
});

describe('recomputeSafetyNetAt', () => {
  const planned = planTrip(
    metroNetwork(),
    {
      lineId: 'M',
      origin: { kind: 'station', stationId: 'm0' },
      destinationId: 'm5',
      wakeStopsBefore: 1,
    },
    NOW,
  );
  if (!planned.ok) throw new Error('plan de test invalide');
  const plan = planned.value;
  const later = NOW + 10 * min;

  it('re-estimates from the station just reached, at the time it was reached', () => {
    // m2 atteinte à `later` : réveil (m4) dans 180 s, arrivée (m5) dans 270 s.
    expect(recomputeSafetyNetAt(plan, 2, later)).toBe(later + 240_000);
  });

  it('keeps a short margin once the wake stop is reached without a trigger', () => {
    expect(recomputeSafetyNetAt(plan, 4, later)).toBe(later + 60_000);
  });

  it('fires immediately once the destination is reached', () => {
    expect(recomputeSafetyNetAt(plan, 5, later)).toBe(later);
  });

  it('clamps out-of-range indexes', () => {
    expect(recomputeSafetyNetAt(plan, -3, NOW)).toBe(plan.safetyNetAt);
    expect(recomputeSafetyNetAt(plan, 42, later)).toBe(later);
  });
});
