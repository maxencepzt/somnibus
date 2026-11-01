import type { VibrationPatternId } from './types';
import { cycleDurationMs, ESCALATION_PATTERN_ID, VIBRATION_PATTERNS } from './patterns';

const ids: VibrationPatternId[] = ['shortPulses', 'longPulses', 'crescendo', 'heartbeat'];

describe('VIBRATION_PATTERNS', () => {
  it.each(ids)('defines %s under its own id', (id) => {
    expect(VIBRATION_PATTERNS[id].id).toBe(id);
  });

  it.each(ids)(
    'gives %s realistic segments that start with a vibration and include pauses',
    (id) => {
      const { segments, repeat } = VIBRATION_PATTERNS[id];
      expect(repeat).toBe(true);
      expect(segments[0]?.amplitude).toBeGreaterThan(0);
      expect(segments.some((s) => s.amplitude === 0)).toBe(true);
      for (const s of segments) {
        expect(s.durationMs).toBeGreaterThanOrEqual(50);
        expect(s.amplitude).toBeGreaterThanOrEqual(0);
        expect(s.amplitude).toBeLessThanOrEqual(1);
      }
      expect(cycleDurationMs(VIBRATION_PATTERNS[id])).toBeGreaterThanOrEqual(1_000);
      expect(cycleDurationMs(VIBRATION_PATTERNS[id])).toBeLessThanOrEqual(4_000);
    },
  );

  it('makes the crescendo grow in amplitude', () => {
    const amplitudes = VIBRATION_PATTERNS.crescendo.segments
      .map((s) => s.amplitude)
      .filter((a) => a > 0);
    expect(amplitudes).toEqual([...amplitudes].sort((a, b) => a - b));
    expect(amplitudes[amplitudes.length - 1]).toBe(1);
    expect(amplitudes[0]).toBeLessThan(0.5);
  });

  it('beats like a heart: two close pulses then a long pause', () => {
    const [lub, gap, dub, rest] = VIBRATION_PATTERNS.heartbeat.segments;
    expect(lub?.amplitude).toBeGreaterThan(0);
    expect(gap?.amplitude).toBe(0);
    expect(dub?.amplitude).toBeGreaterThan(0);
    expect(rest?.durationMs).toBeGreaterThan((gap?.durationMs ?? 0) * 3);
  });

  it('escalates with the pattern that vibrates the most of the time', () => {
    const duty = (id: VibrationPatternId) => {
      const p = VIBRATION_PATTERNS[id];
      const on = p.segments.filter((s) => s.amplitude > 0).reduce((t, s) => t + s.durationMs, 0);
      return on / cycleDurationMs(p);
    };
    for (const id of ids) expect(duty(ESCALATION_PATTERN_ID)).toBeGreaterThanOrEqual(duty(id));
  });
});
