import { metroPlan } from '../testing/builders';
import { ESCALATION_PATTERN_ID, VIBRATION_PATTERNS } from './patterns';
import {
  alarmContextOf,
  alarmTexts,
  buildAlarmProgram,
  buildAlarmProgramForPlan,
  DEFAULT_ALARM_SETTINGS,
  DEFAULT_ESCALATION_DELAY_SECONDS,
  MAX_ESCALATION_DELAY_SECONDS,
  MIN_ESCALATION_DELAY_SECONDS,
} from './program';
import type { AlarmSettings, AudioRoute } from './types';

const HEADPHONES: AudioRoute = { headphones: true, kind: 'bluetooth' };
const SPEAKER: AudioRoute = { headphones: false, kind: 'none' };
const context = { destinationName: 'La Défense', stopsToDestination: 1 };
const settings = (overrides: Partial<AlarmSettings> = {}): AlarmSettings => ({
  ...DEFAULT_ALARM_SETTINGS,
  ...overrides,
});

describe('DEFAULT_ALARM_SETTINGS', () => {
  it('wakes with sound in the headphones and a crescendo vibration, escalating after 30 s', () => {
    expect(DEFAULT_ALARM_SETTINGS).toEqual({
      output: 'soundAndVibration',
      headphonesOnly: true,
      vibrationPatternId: 'crescendo',
      soundId: 'gentleChime',
      escalationDelaySeconds: 30,
    });
  });
});

describe('alarmTexts', () => {
  it('tells where to get off and in how many stops', () => {
    expect(alarmTexts(context)).toEqual({ title: 'Descends à La Défense', body: 'Dans 1 arrêt' });
    expect(alarmTexts({ ...context, stopsToDestination: 2 }).body).toBe('Dans 2 arrêts');
  });

  it('never announces less than one stop', () => {
    expect(alarmTexts({ ...context, stopsToDestination: 0 }).body).toBe('Dans 1 arrêt');
  });
});

describe('alarmContextOf', () => {
  it('reads the destination name and the stops left after the wake stop', () => {
    expect(alarmContextOf(metroPlan(2))).toEqual({ destinationName: 'm5', stopsToDestination: 2 });
  });
});

describe('buildAlarmProgram', () => {
  it('plays sound in the headphones and vibrates, then escalates twice', () => {
    const program = buildAlarmProgram(DEFAULT_ALARM_SETTINGS, HEADPHONES, context);
    expect(program.steps.map((s) => s.afterMs)).toEqual([0, 30_000, 60_000]);
    expect(program.steps.map((s) => s.sound?.route)).toEqual([
      'headphones',
      'headphones',
      'headphones',
    ]);
    expect(program.steps.map((s) => s.sound?.soundId)).toEqual([
      'gentleChime',
      'gentleChime',
      'gentleChime',
    ]);
    const volumes = program.steps.map((s) => s.sound?.volume ?? 0);
    expect(volumes[0]).toBeLessThan(volumes[1] as number);
    expect(volumes[1]).toBeLessThan(volumes[2] as number);
    expect(volumes[2]).toBe(1);
    expect(program.steps[0]?.vibration?.pattern).toBe(VIBRATION_PATTERNS.crescendo);
    expect(program.steps[2]?.vibration?.pattern).toBe(VIBRATION_PATTERNS[ESCALATION_PATTERN_ID]);
    expect(program.title).toBe('Descends à La Défense');
    expect(program.body).toBe('Dans 1 arrêt');
  });

  it('vibrates from the first step when the sound only goes to the headphones', () => {
    const program = buildAlarmProgram(settings({ output: 'sound' }), HEADPHONES, context);
    expect(program.steps[0]?.sound?.route).toBe('headphones');
    expect(program.steps[0]?.vibration).not.toBeNull();
  });

  it('falls back to vibration only when headphones are required but absent', () => {
    const program = buildAlarmProgram(DEFAULT_ALARM_SETTINGS, SPEAKER, context);
    expect(program.steps.every((s) => s.sound === null)).toBe(true);
    expect(program.steps.every((s) => s.vibration !== null)).toBe(true);
  });

  it('falls back to vibration even when sound only was chosen', () => {
    const program = buildAlarmProgram(settings({ output: 'sound' }), SPEAKER, context);
    expect(program.steps.every((s) => s.sound === null && s.vibration !== null)).toBe(true);
  });

  it('uses the system alarm output when headphones are not required', () => {
    const program = buildAlarmProgram(settings({ headphonesOnly: false }), SPEAKER, context);
    expect(program.steps.map((s) => s.sound?.route)).toEqual(['any', 'any', 'any']);
  });

  it('adds vibration only from the first escalation when sound only was chosen on any output', () => {
    const program = buildAlarmProgram(
      settings({ output: 'sound', headphonesOnly: false }),
      HEADPHONES,
      context,
    );
    expect(program.steps[0]?.vibration).toBeNull();
    expect(program.steps[0]?.sound).not.toBeNull();
    expect(program.steps[1]?.vibration?.intensity).toBe(1);
  });

  it('escalates a vibration-only alarm by intensity, then with a more insistent pattern', () => {
    const program = buildAlarmProgram(
      settings({ output: 'vibration', vibrationPatternId: 'heartbeat' }),
      HEADPHONES,
      context,
    );
    expect(program.steps.every((s) => s.sound === null)).toBe(true);
    const [first, second, third] = program.steps.map((s) => s.vibration);
    expect(first?.pattern.id).toBe('heartbeat');
    expect(first?.intensity).toBeLessThan(second?.intensity as number);
    expect(second?.pattern.id).toBe('heartbeat');
    expect(third?.pattern.id).toBe(ESCALATION_PATTERN_ID);
    expect(third?.intensity).toBe(1);
  });

  it('always tells the native side what to do when headphones are lost', () => {
    for (const output of ['vibration', 'sound', 'soundAndVibration'] as const) {
      const program = buildAlarmProgram(settings({ output }), HEADPHONES, context);
      expect(program.onHeadphonesLost.intensity).toBe(1);
      expect(program.onHeadphonesLost.pattern).toBe(VIBRATION_PATTERNS.crescendo);
    }
  });

  it('keeps the escalation delay within sane bounds', () => {
    const delayOf = (escalationDelaySeconds: number) =>
      buildAlarmProgram(settings({ escalationDelaySeconds }), HEADPHONES, context).steps[1]
        ?.afterMs;
    expect(delayOf(1)).toBe(MIN_ESCALATION_DELAY_SECONDS * 1_000);
    expect(delayOf(3_600)).toBe(MAX_ESCALATION_DELAY_SECONDS * 1_000);
    expect(delayOf(Number.NaN)).toBe(DEFAULT_ESCALATION_DELAY_SECONDS * 1_000);
    expect(delayOf(45)).toBe(45_000);
  });
});

describe('buildAlarmProgramForPlan', () => {
  it('names the destination of the plan and the stops left after the wake stop', () => {
    const program = buildAlarmProgramForPlan(DEFAULT_ALARM_SETTINGS, HEADPHONES, metroPlan(2));
    expect(program.title).toBe('Descends à m5');
    expect(program.body).toBe('Dans 2 arrêts');
  });
});
