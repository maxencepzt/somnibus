import { at, fix, T0 } from '../testing/builders';
import { IMPRECISE_FIX_ACCURACY_METERS } from './evaluateFix';
import { PRECISE_SIGNAL_ACCURACY_METERS, SIGNAL_STALE_AFTER_MS, signalOf } from './signal';

describe('signalOf', () => {
  it('has no signal without any fix', () => {
    expect(signalOf(null, T0)).toBe('none');
  });

  it('grades a fresh fix by its accuracy, consistently with the trigger thresholds', () => {
    expect(signalOf(fix(at(0), T0, 15), T0)).toBe('precise');
    expect(signalOf(fix(at(0), T0, PRECISE_SIGNAL_ACCURACY_METERS), T0)).toBe('precise');
    expect(signalOf(fix(at(0), T0, 400, 'network'), T0)).toBe('approximate');
    expect(signalOf(fix(at(0), T0, IMPRECISE_FIX_ACCURACY_METERS), T0)).toBe('approximate');
    expect(signalOf(fix(at(0), T0, IMPRECISE_FIX_ACCURACY_METERS + 1), T0)).toBe('weak');
    expect(signalOf(fix(at(0), T0, Number.NaN), T0)).toBe('weak');
  });

  it('says the signal is stale when the last fix is too old', () => {
    expect(signalOf(fix(at(0), T0, 15), T0 + SIGNAL_STALE_AFTER_MS)).toBe('precise');
    expect(signalOf(fix(at(0), T0, 15), T0 + SIGNAL_STALE_AFTER_MS + 1)).toBe('stale');
  });

  it('does not call a fix dated in the future stale', () => {
    expect(signalOf(fix(at(0), T0 + 3_600_000, 15), T0)).toBe('precise');
  });
});
