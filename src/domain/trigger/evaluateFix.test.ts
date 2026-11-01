import type { TripProgress } from '../trip/types';
import { at, fix, lassoPlan, metroPlan, T0 } from '../testing/builders';
import {
  evaluateFix,
  IMPRECISE_FIX_ACCURACY_METERS,
  STALE_FIX_TOLERANCE_MS,
  type FixEvaluation,
} from './evaluateFix';

// Métro de test : m0..m5 tous les 700 m vers l'est, réveil à m4 (2 800 m), zone de 400 m.
const plan = metroPlan();
const start: TripProgress = { reachedIndex: 0, lastFix: null };
const s = 1_000;
const progressAt = (reachedIndex: number, lastFix = fix(at(reachedIndex * 700), T0)) => ({
  reachedIndex,
  lastFix,
});
const IMPRECISE = IMPRECISE_FIX_ACCURACY_METERS + 1;

const accepted = (result: FixEvaluation) => {
  if (!result.accepted) throw new Error(`position refusée : ${result.rejection}`);
  return result;
};

describe('evaluateFix progress', () => {
  it('advances progress to the last station passed, with a fractional position', () => {
    const f = fix(at(1_000, 30), T0 + 60 * s);
    const result = accepted(evaluateFix(plan, start, f));
    expect(result.trigger).toBeNull();
    expect(result.progress).toMatchObject({ reachedIndex: 1, lastFix: f, lastFixAt: f.timestamp });
    expect(result.progress.position).toBeCloseTo(1_000 / 700, 2);
    expect(result.distanceToWakeMeters).toBeCloseTo(1_800, -1);
  });

  it('counts a station as reached when the fix is within its arrival radius', () => {
    const result = evaluateFix(plan, start, fix(at(1_250), T0 + 60 * s));
    expect(result.progress.reachedIndex).toBe(2);
    expect(result.progress.position).toBe(2);
  });

  it('never moves progress backwards', () => {
    const result = evaluateFix(plan, progressAt(3), fix(at(700), T0 + s));
    expect(result.progress.reachedIndex).toBe(3);
    expect(result.progress.position).toBe(3);
    expect(result.trigger).toBeNull();
  });

  it('keeps progress when the fix is far from the line', () => {
    const f = fix(at(2_800, 3_000), T0 + 60 * s);
    const result = evaluateFix(plan, progressAt(1), f);
    expect(result.progress).toMatchObject({ reachedIndex: 1, lastFix: f });
    expect(result.trigger).toBeNull();
  });
});

describe('evaluateFix triggers', () => {
  it('triggers on a precise fix inside the wake zone', () => {
    expect(evaluateFix(plan, progressAt(3), fix(at(2_450, 50), T0 + 30 * s)).trigger).toBe('zone');
  });

  it('triggers at the zone border', () => {
    expect(evaluateFix(plan, progressAt(3), fix(at(2_400), T0 + 30 * s, 5)).trigger).toBe('zone');
  });

  it('does not trigger on an imprecise fix inside the zone', () => {
    const f = fix(at(2_450), T0 + 30 * s, IMPRECISE, 'network');
    const result = accepted(evaluateFix(plan, progressAt(3), f));
    expect(result.trigger).toBeNull();
    expect(result.progress.lastFix).toBe(f);
  });

  it('triggers on progress when the wake stop was passed during a gap in positions', () => {
    // 450 m après m4, hors zone, deux minutes plus tard : vitesse plausible.
    const result = evaluateFix(plan, progressAt(2), fix(at(3_250), T0 + 120 * s));
    expect(result.progress.reachedIndex).toBe(4);
    expect(result.trigger).toBe('progress');
  });

  it('triggers on progress at the next precise fix once the wake stop was reached', () => {
    const result = evaluateFix(plan, progressAt(4), fix(at(1_000), T0 + s));
    expect(result.trigger).toBe('progress');
  });
});

describe('evaluateFix plausibility', () => {
  it('lets an imprecise fix advance only one station at a time', () => {
    const f = fix(at(2_800), T0 + 300 * s, IMPRECISE, 'network');
    const result = evaluateFix(plan, progressAt(1), f);
    expect(result.progress.reachedIndex).toBe(2);
    expect(result.progress.position).toBe(2);
    expect(result.trigger).toBeNull();
  });

  it('ignores an imprecise fix that would mean an impossible speed', () => {
    const f = fix(at(2_800), T0 + s, IMPRECISE, 'network');
    expect(evaluateFix(plan, progressAt(3), f).progress.reachedIndex).toBe(3);
  });

  it('holds back a precise jump of several stations at an impossible speed', () => {
    const result = evaluateFix(plan, progressAt(1), fix(at(3_250), T0 + 5 * s));
    expect(result.progress).toMatchObject({ reachedIndex: 1, position: 1, pendingIndex: 4 });
    expect(result.trigger).toBeNull();
  });

  it('does not ring for an aberrant fix that lands in the zone', () => {
    const result = evaluateFix(plan, progressAt(1), fix(at(2_800), T0 + 5 * s));
    expect(result.trigger).toBeNull();
  });

  it('accepts the jump once a second fix confirms it', () => {
    const first = evaluateFix(plan, progressAt(1), fix(at(3_250), T0 + 5 * s));
    const second = evaluateFix(plan, first.progress, fix(at(3_300), T0 + 7 * s));
    expect(second.progress.reachedIndex).toBe(4);
    expect(second.progress.pendingIndex).toBeUndefined();
    expect(second.trigger).toBe('progress');
  });

  it('forgets the jump when the next fix contradicts it', () => {
    const first = evaluateFix(plan, progressAt(1), fix(at(3_250), T0 + 5 * s));
    const second = evaluateFix(plan, first.progress, fix(at(800), T0 + 7 * s));
    expect(second.progress.reachedIndex).toBe(1);
    expect(second.progress.pendingIndex).toBeUndefined();
  });

  it('accepts a first fix several stations ahead when enough time has passed since planning', () => {
    const result = evaluateFix(plan, start, fix(at(2_100), plan.plannedAt + 300 * s));
    expect(result.progress.reachedIndex).toBe(3);
  });
});

describe('evaluateFix clocks', () => {
  it('is not blocked by a fix dated in the future', () => {
    const future = accepted(evaluateFix(plan, start, fix(at(300), T0 + 3_600 * s), T0 + 10 * s));
    expect(future.progress.lastFixAt).toBe(T0 + 10 * s);
    const next = evaluateFix(plan, future.progress, fix(at(1_000), T0 + 70 * s), T0 + 70 * s);
    expect(next.accepted).toBe(true);
    expect(next.progress.reachedIndex).toBe(1);
  });

  it('accepts a fix slightly older than the previous one', () => {
    const progress = { ...progressAt(2, fix(at(1_400), T0 + 10 * s)), lastFixAt: T0 + 10 * s };
    const f = fix(at(1_500), T0 + 10 * s - STALE_FIX_TOLERANCE_MS);
    expect(evaluateFix(plan, progress, f, T0 + 11 * s).accepted).toBe(true);
  });

  it('ignores a fix much older than the previous one', () => {
    const progress = { ...progressAt(2, fix(at(1_400), T0 + 60 * s)), lastFixAt: T0 + 60 * s };
    const f = fix(at(2_800), T0 + 60 * s - STALE_FIX_TOLERANCE_MS - 1);
    expect(evaluateFix(plan, progress, f, T0 + 61 * s)).toEqual({
      accepted: false,
      rejection: 'stale',
      progress,
      trigger: null,
      distanceToWakeMeters: null,
    });
  });

  it('rejects malformed fixes', () => {
    const bad = [
      fix({ lat: Number.NaN, lon: 2.3 }, T0),
      fix(at(100), Number.NaN),
      fix(at(100), T0, -1),
      fix(at(100), T0, Number.POSITIVE_INFINITY),
    ];
    for (const f of bad) {
      expect(evaluateFix(plan, start, f)).toMatchObject({ accepted: false, rejection: 'invalid' });
    }
    expect(evaluateFix(plan, start, fix(at(100), T0), Number.NaN)).toMatchObject({
      accepted: false,
    });
  });
});

describe('evaluateFix on a lasso-shaped route', () => {
  // x(0) → a(1 000 E) → b(2 000 E) → c(1 500 E, 1 000 N) → a → y(1 000 E, 1 000 S) ; réveil au 2e a.
  const lasso = lassoPlan();

  it('wakes at the second pass through the shared station', () => {
    expect(lasso.wakeIndex).toBe(4);
    expect(lasso.stops.map((st) => st.id)).toEqual(['x', 'a', 'b', 'c', 'a', 'y']);
  });

  it('does not ring at the first pass through the wake station', () => {
    const result = evaluateFix(lasso, start, fix(at(1_000, -30), T0 + 120 * s));
    expect(result.progress.reachedIndex).toBe(1);
    expect(result.trigger).toBeNull();
  });

  it('rings in the zone once the stop before the wake stop is reached', () => {
    const progress = { reachedIndex: 3, lastFix: fix(at(1_500, 1_000), T0) };
    expect(evaluateFix(lasso, progress, fix(at(1_100, 200), T0 + 60 * s)).trigger).toBe('zone');
  });
});
