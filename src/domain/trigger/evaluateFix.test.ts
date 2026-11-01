import type { TripProgress } from '../trip/types';
import { at, fix, metroPlan, T0 } from '../testing/builders';
import { evaluateFix, IMPRECISE_FIX_ACCURACY_METERS } from './evaluateFix';

// Métro de test : m0..m5 tous les 700 m vers l'est, réveil à m4 (2 800 m), zone de 400 m.
const plan = metroPlan();
const start: TripProgress = { reachedIndex: 0, lastFix: null };
const progressAt = (reachedIndex: number, lastFix = fix(at(reachedIndex * 700), T0)) => ({
  reachedIndex,
  lastFix,
});

describe('evaluateFix', () => {
  it('advances progress to the last station passed without triggering', () => {
    const f = fix(at(1_000, 30), T0 + 60_000);
    const result = evaluateFix(plan, start, f);
    expect(result).toMatchObject({ accepted: true, trigger: null });
    expect(result.progress).toEqual({ reachedIndex: 1, lastFix: f });
    expect(result.distanceToWakeMeters).toBeCloseTo(1_800, -1);
  });

  it('counts a station as reached when the fix is within its arrival radius', () => {
    const result = evaluateFix(plan, start, fix(at(1_250), T0));
    expect(result.progress.reachedIndex).toBe(2);
  });

  it('triggers on a precise fix inside the wake zone', () => {
    const result = evaluateFix(plan, progressAt(3), fix(at(2_450, 50), T0 + 1));
    expect(result.trigger).toBe('zone');
  });

  it('triggers at the zone border', () => {
    const result = evaluateFix(plan, progressAt(3), fix(at(2_400), T0 + 1, 5));
    expect(result.trigger).toBe('zone');
  });

  it('does not trigger on an imprecise fix inside the zone', () => {
    const f = fix(at(2_450), T0 + 1, IMPRECISE_FIX_ACCURACY_METERS + 1, 'network');
    const result = evaluateFix(plan, progressAt(3), f);
    expect(result.trigger).toBeNull();
    expect(result.accepted).toBe(true);
    expect(result.progress.lastFix).toBe(f);
  });

  it('lets an imprecise fix move progress forward without triggering', () => {
    const result = evaluateFix(plan, progressAt(3), fix(at(2_800), T0 + 1, 2_000, 'network'));
    expect(result.progress.reachedIndex).toBe(4);
    expect(result.trigger).toBeNull();
  });

  it('triggers on progress when the wake stop was passed during a gap in positions', () => {
    // 450 m après m4, hors zone, mais la progression a dépassé l'arrêt de réveil.
    const result = evaluateFix(plan, progressAt(2), fix(at(3_250), T0 + 1));
    expect(result.progress.reachedIndex).toBe(4);
    expect(result.trigger).toBe('progress');
  });

  it('triggers on progress at the next precise fix once an imprecise one reached the wake stop', () => {
    const result = evaluateFix(plan, progressAt(4), fix(at(1_000), T0 + 1));
    expect(result.progress.reachedIndex).toBe(4);
    expect(result.trigger).toBe('progress');
  });

  it('never moves progress backwards', () => {
    const result = evaluateFix(plan, progressAt(3), fix(at(700), T0 + 1));
    expect(result.progress.reachedIndex).toBe(3);
    expect(result.trigger).toBeNull();
  });

  it('ignores fixes older than the last one', () => {
    const last = fix(at(1_400), T0 + 10_000);
    const progress = { reachedIndex: 2, lastFix: last };
    const result = evaluateFix(plan, progress, fix(at(2_800), T0 + 9_999));
    expect(result).toEqual({
      accepted: false,
      rejection: 'stale',
      progress,
      trigger: null,
      distanceToWakeMeters: null,
    });
  });

  it('accepts a fix with the same timestamp as the last one', () => {
    const last = fix(at(1_400), T0);
    expect(evaluateFix(plan, progressAt(2, last), fix(at(1_500), T0)).accepted).toBe(true);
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
  });

  it('keeps progress when the fix is far from the line', () => {
    const f = fix(at(2_800, 3_000), T0);
    const result = evaluateFix(plan, progressAt(1), f);
    expect(result.progress).toEqual({ reachedIndex: 1, lastFix: f });
    expect(result.trigger).toBeNull();
  });
});
