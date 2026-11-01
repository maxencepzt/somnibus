import { buildAlarmProgramForPlan, DEFAULT_ALARM_SETTINGS } from '../alarm/program';
import { recomputeSafetyNetAt } from '../planning/safetyNet';
import { at, fix, HEADPHONES, metroPlan, T0 } from '../testing/builders';
import { NATIVE_SAFETY_NET_DELAY_MS, reduceTrip } from './reduceTrip';
import { toTripStatus } from './status';
import type { TripEvent, TripState } from './types';

// m0..m5 tous les 700 m vers l'est, réveil à m4 (index 4), filet à T0 + 420 s.
const plan = metroPlan();
const program = buildAlarmProgramForPlan(DEFAULT_ALARM_SETTINGS, HEADPHONES, plan);
const idle: TripState = { phase: 'idle' };
const start: TripEvent = { type: 'START', plan, program, now: T0 };

const riding = reduceTrip(idle, start).state;
const alarming = reduceTrip(riding, { type: 'TICK', now: plan.safetyNetAt }).state;
const awake = reduceTrip(alarming, { type: 'ACKNOWLEDGE', now: plan.safetyNetAt + 5_000 }).state;
const cancelled = reduceTrip(riding, { type: 'CANCEL', now: T0 + 1_000 }).state;

const ridingStatus = (reachedIndex: number) => toTripStatus(plan, reachedIndex, 'riding');
const alarmingStatus = toTripStatus(plan, 0, 'alarming');

const expectIgnored = (state: TripState, event: TripEvent) => {
  const transition = reduceTrip(state, event);
  expect(transition.state).toBe(state);
  expect(transition.commands).toEqual([]);
};

describe('reduceTrip START', () => {
  it('starts riding, tracking, the native safety net and the status', () => {
    const { state, commands } = reduceTrip(idle, start);
    expect(state).toEqual({
      phase: 'riding',
      plan,
      program,
      progress: { reachedIndex: 0, lastFix: null },
      startedAt: T0,
      safetyNetAt: plan.safetyNetAt,
    });
    expect(commands).toEqual([
      { type: 'START_TRACKING', plan, program },
      {
        type: 'SCHEDULE_SAFETY_NET',
        at: plan.safetyNetAt + NATIVE_SAFETY_NET_DELAY_MS,
        title: program.title,
        body: program.body,
      },
      { type: 'SHOW_STATUS', status: ridingStatus(0) },
    ]);
  });

  it('schedules the native safety net one minute after the JS one so JS rings first', () => {
    expect(NATIVE_SAFETY_NET_DELAY_MS).toBe(60_000);
  });

  it('starts a new trip after waking up or cancelling', () => {
    expect(reduceTrip(awake, start).state.phase).toBe('riding');
    expect(reduceTrip(cancelled, start).state.phase).toBe('riding');
  });

  it('is ignored during a trip', () => {
    expectIgnored(riding, start);
    expectIgnored(alarming, start);
  });
});

describe('reduceTrip LOCATION', () => {
  it('advances progress, reschedules the safety net and updates the status', () => {
    const f = fix(at(1_450), T0 + 200_000);
    const { state, commands } = reduceTrip(riding, { type: 'LOCATION', fix: f });
    const safetyNetAt = recomputeSafetyNetAt(plan, 2, f.timestamp);
    expect(state).toMatchObject({
      phase: 'riding',
      progress: { reachedIndex: 2, lastFix: f },
      safetyNetAt,
    });
    expect(commands).toEqual([
      {
        type: 'SCHEDULE_SAFETY_NET',
        at: safetyNetAt + NATIVE_SAFETY_NET_DELAY_MS,
        title: program.title,
        body: program.body,
      },
      { type: 'UPDATE_STATUS', status: ridingStatus(2) },
    ]);
  });

  it('only remembers the fix when progress does not move', () => {
    const f = fix(at(300), T0 + 30_000);
    const { state, commands } = reduceTrip(riding, { type: 'LOCATION', fix: f });
    expect(state).toMatchObject({ phase: 'riding', progress: { reachedIndex: 0, lastFix: f } });
    expect(commands).toEqual([]);
  });

  it('rings when a fix enters the wake zone', () => {
    const f = fix(at(2_500), T0 + 300_000);
    const { state, commands } = reduceTrip(riding, { type: 'LOCATION', fix: f });
    expect(state).toEqual({
      phase: 'alarming',
      plan,
      program,
      progress: { reachedIndex: 3, lastFix: f },
      startedAt: T0,
      alarmStartedAt: f.timestamp,
      trigger: 'zone',
      headphonesLost: false,
    });
    expect(commands).toEqual([
      { type: 'PLAY_ALARM', program },
      { type: 'CANCEL_SAFETY_NET' },
      { type: 'UPDATE_STATUS', status: alarmingStatus },
    ]);
  });

  it('rings on progress when the wake stop was passed between two fixes', () => {
    const { state } = reduceTrip(riding, {
      type: 'LOCATION',
      fix: fix(at(3_250), T0 + 300_000),
    });
    expect(state).toMatchObject({ phase: 'alarming', trigger: 'progress' });
  });

  it('ignores a fix older than the last one', () => {
    const moved = reduceTrip(riding, { type: 'LOCATION', fix: fix(at(1_450), T0 + 200_000) });
    expectIgnored(moved.state, { type: 'LOCATION', fix: fix(at(2_500), T0 + 100_000) });
  });

  it('is ignored outside riding', () => {
    const event: TripEvent = { type: 'LOCATION', fix: fix(at(2_500), T0 + 1) };
    expectIgnored(idle, event);
    expectIgnored(alarming, event);
    expectIgnored(awake, event);
  });
});

describe('reduceTrip TICK', () => {
  it('does nothing before the safety net deadline', () => {
    expectIgnored(riding, { type: 'TICK', now: plan.safetyNetAt - 1 });
  });

  it('does nothing when the clock goes backwards', () => {
    expectIgnored(riding, { type: 'TICK', now: T0 - 3_600_000 });
  });

  it('rings when the safety net deadline is reached', () => {
    const { state, commands } = reduceTrip(riding, { type: 'TICK', now: plan.safetyNetAt });
    expect(state).toMatchObject({
      phase: 'alarming',
      trigger: 'safetyNet',
      alarmStartedAt: plan.safetyNetAt,
      headphonesLost: false,
    });
    expect(commands).toEqual([
      { type: 'PLAY_ALARM', program },
      { type: 'CANCEL_SAFETY_NET' },
      { type: 'UPDATE_STATUS', status: alarmingStatus },
    ]);
  });

  it('uses the recomputed deadline', () => {
    const moved = reduceTrip(riding, { type: 'LOCATION', fix: fix(at(1_450), T0 + 200_000) });
    expectIgnored(moved.state, { type: 'TICK', now: plan.safetyNetAt });
  });

  it('is ignored outside riding', () => {
    expectIgnored(idle, { type: 'TICK', now: T0 });
    expectIgnored(alarming, { type: 'TICK', now: T0 + 3_600_000 });
  });
});

describe('reduceTrip NATIVE_ALARM', () => {
  it('follows a native geofence alarm without playing it a second time', () => {
    const { state, commands } = reduceTrip(riding, {
      type: 'NATIVE_ALARM',
      source: 'geofence',
      now: T0 + 300_000,
    });
    expect(state).toMatchObject({
      phase: 'alarming',
      trigger: 'nativeGeofence',
      alarmStartedAt: T0 + 300_000,
    });
    expect(commands).toEqual([
      { type: 'CANCEL_SAFETY_NET' },
      { type: 'UPDATE_STATUS', status: alarmingStatus },
    ]);
  });

  it('follows the native safety net', () => {
    const { state } = reduceTrip(riding, {
      type: 'NATIVE_ALARM',
      source: 'safetyNet',
      now: T0 + 500_000,
    });
    expect(state).toMatchObject({ phase: 'alarming', trigger: 'nativeSafetyNet' });
  });

  it('is ignored when already alarming or idle', () => {
    const event: TripEvent = { type: 'NATIVE_ALARM', source: 'geofence', now: T0 };
    expectIgnored(alarming, event);
    expectIgnored(idle, event);
  });
});

describe('reduceTrip HEADPHONES_LOST', () => {
  it('remembers that headphones were lost while alarming', () => {
    const { state, commands } = reduceTrip(alarming, { type: 'HEADPHONES_LOST', now: T0 });
    expect(state).toMatchObject({ phase: 'alarming', headphonesLost: true });
    expect(commands).toEqual([]);
  });

  it('is ignored when already lost or outside an alarm', () => {
    const lost = reduceTrip(alarming, { type: 'HEADPHONES_LOST', now: T0 }).state;
    expectIgnored(lost, { type: 'HEADPHONES_LOST', now: T0 + 1 });
    expectIgnored(riding, { type: 'HEADPHONES_LOST', now: T0 });
  });
});

describe('reduceTrip ACKNOWLEDGE', () => {
  it('stops everything once the user is awake', () => {
    const now = plan.safetyNetAt + 5_000;
    const { state, commands } = reduceTrip(alarming, { type: 'ACKNOWLEDGE', now });
    expect(state).toEqual({ phase: 'awake', plan, trigger: 'safetyNet', acknowledgedAt: now });
    expect(commands).toEqual([
      { type: 'STOP_ALARM' },
      { type: 'CANCEL_SAFETY_NET' },
      { type: 'STOP_TRACKING' },
      { type: 'END_STATUS' },
    ]);
  });

  it('is ignored when no alarm is ringing', () => {
    expectIgnored(riding, { type: 'ACKNOWLEDGE', now: T0 });
    expectIgnored(awake, { type: 'ACKNOWLEDGE', now: T0 });
  });
});

describe('reduceTrip CANCEL', () => {
  it('stops tracking, the safety net and the status while riding', () => {
    const { state, commands } = reduceTrip(riding, { type: 'CANCEL', now: T0 + 1_000 });
    expect(state).toEqual({ phase: 'cancelled', plan, cancelledAt: T0 + 1_000 });
    expect(commands).toEqual([
      { type: 'CANCEL_SAFETY_NET' },
      { type: 'STOP_TRACKING' },
      { type: 'END_STATUS' },
    ]);
  });

  it('also stops the alarm while alarming', () => {
    const { state, commands } = reduceTrip(alarming, { type: 'CANCEL', now: T0 + 1_000 });
    expect(state.phase).toBe('cancelled');
    expect(commands).toEqual([
      { type: 'STOP_ALARM' },
      { type: 'CANCEL_SAFETY_NET' },
      { type: 'STOP_TRACKING' },
      { type: 'END_STATUS' },
    ]);
  });

  it('is ignored outside a trip', () => {
    expectIgnored(idle, { type: 'CANCEL', now: T0 });
    expectIgnored(cancelled, { type: 'CANCEL', now: T0 });
  });
});

describe('reduceTrip RESTORE', () => {
  it('resumes riding and tracking for a trip found on the native side', () => {
    const { state, commands } = reduceTrip(idle, {
      type: 'RESTORE',
      plan,
      program,
      alarming: false,
      now: T0 + 120_000,
    });
    expect(state).toEqual({
      phase: 'riding',
      plan,
      program,
      progress: { reachedIndex: 0, lastFix: null },
      startedAt: plan.plannedAt,
      safetyNetAt: plan.safetyNetAt,
    });
    expect(commands).toEqual([
      { type: 'START_TRACKING', plan, program },
      { type: 'SHOW_STATUS', status: ridingStatus(0) },
    ]);
  });

  it('resumes an alarm already ringing natively without playing it again', () => {
    const now = T0 + 300_000;
    const { state, commands } = reduceTrip(idle, {
      type: 'RESTORE',
      plan,
      program,
      alarming: true,
      now,
    });
    expect(state).toEqual({
      phase: 'alarming',
      plan,
      program,
      progress: { reachedIndex: 0, lastFix: null },
      startedAt: plan.plannedAt,
      alarmStartedAt: now,
      trigger: 'nativeGeofence',
      headphonesLost: false,
    });
    expect(commands).toEqual([
      { type: 'START_TRACKING', plan, program },
      { type: 'SHOW_STATUS', status: alarmingStatus },
    ]);
  });

  it('attributes a restored alarm to the native safety net once its deadline has passed', () => {
    const { state } = reduceTrip(idle, {
      type: 'RESTORE',
      plan,
      program,
      alarming: true,
      now: plan.safetyNetAt + NATIVE_SAFETY_NET_DELAY_MS,
    });
    expect(state).toMatchObject({ trigger: 'nativeSafetyNet' });
  });

  it('is ignored during a trip', () => {
    const event: TripEvent = { type: 'RESTORE', plan, program, alarming: true, now: T0 };
    expectIgnored(riding, event);
    expectIgnored(alarming, event);
  });
});

describe('reduceTrip RESET', () => {
  it('goes back home after waking up or cancelling', () => {
    expect(reduceTrip(awake, { type: 'RESET' })).toEqual({ state: idle, commands: [] });
    expect(reduceTrip(cancelled, { type: 'RESET' })).toEqual({ state: idle, commands: [] });
  });

  it('is ignored when idle or during a trip', () => {
    expectIgnored(idle, { type: 'RESET' });
    expectIgnored(riding, { type: 'RESET' });
    expectIgnored(alarming, { type: 'RESET' });
  });
});
