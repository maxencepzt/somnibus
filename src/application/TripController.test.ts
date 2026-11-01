import {
  FakeAlarmPlayer,
  FakeAudioRouteMonitor,
  FakeClock,
  FakePermissionsGateway,
  FakeSafetyNetScheduler,
  FakeTripStatusPresenter,
  FakeTripTracker,
} from '@/adapters/fake';
import {
  buildAlarmProgramForPlan,
  DEFAULT_ALARM_SETTINGS,
  NATIVE_SAFETY_NET_DELAY_MS,
  type JournalEntry,
  type JournalTrip,
  type PermissionKind,
  type TripJournalRepository,
  type TripRequest,
  type TripState,
  type Unsubscribe,
} from '@/domain';
import {
  at,
  fix,
  HEADPHONES,
  metroNetwork,
  metroPlan,
  NO_HEADPHONES,
  T0,
} from '@/domain/testing/builders';

import type { Ticker } from './scheduling';
import {
  STALE_STOP_TOLERANCE_MS,
  TICK_INTERVAL_MS,
  TripController,
  type TripControllerDeps,
} from './TripController';

class InMemoryJournal implements TripJournalRepository {
  readonly trips = new Map<string, { startedAt: number; entries: JournalEntry[] }>();
  startTrip(id: string, at: number): void {
    this.trips.set(id, { startedAt: at, entries: [] });
  }
  append(tripId: string, entry: JournalEntry): void {
    this.trips.get(tripId)?.entries.push(entry);
  }
  list(): readonly JournalTrip[] {
    return [...this.trips].map(([id, t]) => ({ id, ...t }));
  }
  export(tripId: string): string {
    return JSON.stringify(this.trips.get(tripId));
  }
  clear(): void {
    this.trips.clear();
  }
  kinds(tripId: string): string[] {
    return (this.trips.get(tripId)?.entries ?? []).map((e) => e.kind);
  }
}

class FakeTicker implements Ticker {
  readonly callbacks = new Set<() => void>();
  lastInterval: number | null = null;
  every(ms: number, callback: () => void): Unsubscribe {
    this.lastInterval = ms;
    this.callbacks.add(callback);
    return () => this.callbacks.delete(callback);
  }
  tick(): void {
    for (const callback of [...this.callbacks]) callback();
  }
  get active(): boolean {
    return this.callbacks.size > 0;
  }
}

const ALL_GRANTED: PermissionKind[] = [
  'locationForeground',
  'locationAlways',
  'notifications',
  'alarms',
];

interface TestDeps extends TripControllerDeps {
  readonly tracker: FakeTripTracker;
  readonly player: FakeAlarmPlayer;
  readonly audio: FakeAudioRouteMonitor;
  readonly safetyNet: FakeSafetyNetScheduler;
  readonly presenter: FakeTripStatusPresenter;
  readonly permissions: FakePermissionsGateway;
  readonly journal: InMemoryJournal;
  readonly clock: FakeClock;
  readonly ticker: FakeTicker;
}

const setup = (overrides: Partial<TestDeps> = {}) => {
  const permissions = new FakePermissionsGateway();
  for (const kind of ALL_GRANTED) permissions.statuses.set(kind, 'granted');
  let ids = 0;
  const deps: TestDeps = {
    network: metroNetwork(),
    tracker: new FakeTripTracker(),
    player: new FakeAlarmPlayer(),
    audio: new FakeAudioRouteMonitor(HEADPHONES, 0.6),
    safetyNet: new FakeSafetyNetScheduler(),
    presenter: new FakeTripStatusPresenter(),
    permissions,
    journal: new InMemoryJournal(),
    clock: new FakeClock(T0),
    ticker: new FakeTicker(),
    newId: () => `trip-${(ids += 1)}`,
    ...overrides,
  };
  const controller = new TripController(deps);
  return { controller, ...deps };
};

const request: TripRequest = {
  lineId: 'M',
  origin: { kind: 'station', stationId: 'm0' },
  destinationId: 'm5',
  wakeStopsBefore: 1,
};
const plan = metroPlan();
const program = buildAlarmProgramForPlan(DEFAULT_ALARM_SETTINGS, HEADPHONES, plan);

const started = async (overrides: Partial<TestDeps> = {}) => {
  const env = setup(overrides);
  const outcome = await env.controller.start(request, DEFAULT_ALARM_SETTINGS);
  if (outcome.kind !== 'started') throw new Error(`départ attendu, reçu ${outcome.kind}`);
  return env;
};

const alarmingByZone = async () => {
  const env = await started();
  env.tracker.fixes.emit(fix(at(2_500), T0 + 300_000));
  await env.controller.settled();
  return env;
};

describe('TripController.start', () => {
  it('plans the trip, starts tracking, the safety net and the status', async () => {
    const { controller, tracker, safetyNet, presenter, journal, ticker } = setup();
    const outcome = await controller.start(request, DEFAULT_ALARM_SETTINGS);

    expect(outcome).toEqual({ kind: 'started', plan, program, warnings: [] });
    expect(controller.getState()).toMatchObject({ phase: 'riding', plan, program });
    expect(tracker.session).toEqual({
      sessionId: 'trip-1',
      plan,
      program,
      status: expect.objectContaining({ phase: 'riding', stopsBeforeWake: 4 }),
    });
    expect(safetyNet.scheduled).toEqual({
      at: plan.safetyNetAt + NATIVE_SAFETY_NET_DELAY_MS,
      title: 'Descends à m5',
      body: 'Dans 1 arrêt',
    });
    expect(presenter.current).toMatchObject({ phase: 'riding', wakeStationName: 'm4' });
    expect(journal.trips.get('trip-1')?.startedAt).toBe(T0);
    expect(journal.kinds('trip-1')).toEqual(['tripStarted']);
    expect(ticker.active).toBe(true);
    expect(ticker.lastInterval).toBe(TICK_INTERVAL_MS);
  });

  it('asks for confirmation when the alarm will only vibrate for lack of headphones', async () => {
    const { controller, tracker } = setup({ audio: new FakeAudioRouteMonitor(NO_HEADPHONES, 0.6) });
    const outcome = await controller.start(request, DEFAULT_ALARM_SETTINGS);
    expect(outcome).toEqual({
      kind: 'needsConfirmation',
      plan,
      warnings: [{ code: 'NO_HEADPHONES', severity: 'warning', fallback: 'vibration' }],
    });
    expect(controller.getState().phase).toBe('idle');
    expect(tracker.startCount).toBe(0);
  });

  it('starts anyway once confirmed, with a vibration-only program', async () => {
    const { controller, tracker } = setup({ audio: new FakeAudioRouteMonitor(NO_HEADPHONES, 0.6) });
    const outcome = await controller.start(request, DEFAULT_ALARM_SETTINGS, { confirmed: true });
    expect(outcome.kind).toBe('started');
    expect(tracker.session?.program.steps.every((s) => s.sound === null)).toBe(true);
  });

  it('refuses to start when location is denied, even if confirmed', async () => {
    const env = setup();
    env.permissions.statuses.set('locationForeground', 'denied');
    const outcome = await env.controller.start(request, DEFAULT_ALARM_SETTINGS, {
      confirmed: true,
    });
    expect(outcome).toMatchObject({
      kind: 'blocked',
      warnings: [{ code: 'LOCATION_DENIED', severity: 'blocking' }],
    });
    expect(env.controller.getState().phase).toBe('idle');
  });

  it('returns informational warnings with a started trip', async () => {
    const env = setup();
    env.permissions.statuses.set('locationAlways', 'denied');
    const outcome = await env.controller.start(request, DEFAULT_ALARM_SETTINGS);
    expect(outcome).toMatchObject({
      kind: 'started',
      warnings: [{ code: 'BACKGROUND_LOCATION_DENIED', severity: 'info' }],
    });
  });

  it('reports planning errors', async () => {
    const { controller } = setup();
    expect(await controller.start({ ...request, lineId: 'Z' }, DEFAULT_ALARM_SETTINGS)).toEqual({
      kind: 'planError',
      error: { code: 'UNKNOWN_LINE', lineId: 'Z' },
    });
  });

  it('refuses a second trip while one is active', async () => {
    const { controller } = await started();
    expect(await controller.start(request, DEFAULT_ALARM_SETTINGS)).toEqual({ kind: 'busy' });
  });
});

describe('TripController during the ride', () => {
  it('follows progress, updates the status and reschedules the safety net', async () => {
    const { controller, tracker, presenter, safetyNet, journal } = await started();
    tracker.fixes.emit(fix(at(1_450), T0 + 200_000));
    await controller.settled();

    expect(presenter.current?.stopsBeforeWake).toBe(2);
    const state = controller.getState();
    expect(state.phase === 'riding' && state.safetyNetAt).toBeGreaterThan(plan.safetyNetAt);
    expect(safetyNet.scheduled?.at).toBe(
      (state.phase === 'riding' ? state.safetyNetAt : 0) + NATIVE_SAFETY_NET_DELAY_MS,
    );
    expect(journal.kinds('trip-1')).toEqual(['tripStarted', 'fix', 'progress']);
    expect(journal.trips.get('trip-1')?.entries[2]).toEqual({
      kind: 'progress',
      at: T0 + 200_000,
      reachedIndex: 2,
      stationName: 'm2',
    });
  });

  it('journals every fix with its distance to the wake stop', async () => {
    const { controller, tracker, journal } = await started();
    const f = fix(at(300), T0 + 30_000);
    tracker.fixes.emit(f);
    await controller.settled();
    expect(journal.trips.get('trip-1')?.entries[1]).toEqual({
      kind: 'fix',
      at: f.timestamp,
      fix: f,
      distanceToWakeMeters: expect.closeTo(2_500, -1),
    });
  });

  it('rings when entering the wake zone', async () => {
    const { controller, player, safetyNet, presenter, journal, ticker } = await alarmingByZone();
    expect(controller.getState()).toMatchObject({ phase: 'alarming', trigger: 'zone' });
    expect(player.playing).toEqual(program);
    expect(safetyNet.scheduled).toBeNull();
    expect(presenter.current?.phase).toBe('alarming');
    expect(journal.kinds('trip-1')).toContain('alarm');
    expect(ticker.active).toBe(false);
  });

  it('rings when the ticker reaches the safety net deadline', async () => {
    const { controller, clock, ticker, player } = await started();
    clock.set(plan.safetyNetAt - 1);
    ticker.tick();
    expect(controller.getState().phase).toBe('riding');
    clock.set(plan.safetyNetAt);
    ticker.tick();
    await controller.settled();
    expect(controller.getState()).toMatchObject({ phase: 'alarming', trigger: 'safetyNet' });
    expect(player.playing).toEqual(program);
  });

  it('follows a native alarm without playing it again', async () => {
    const { controller, tracker, player, journal } = await started();
    tracker.nativeAlarms.emit({ source: 'geofence', at: T0 + 300_000 });
    await controller.settled();
    expect(controller.getState()).toMatchObject({ phase: 'alarming', trigger: 'nativeGeofence' });
    expect(player.playing).toBeNull();
    expect(journal.trips.get('trip-1')?.entries.at(-1)).toEqual({
      kind: 'alarm',
      at: T0 + 300_000,
      trigger: 'nativeGeofence',
    });
  });

  it('journals tracking errors', async () => {
    const { controller, tracker, journal } = await started();
    tracker.errors.emit({ code: 'locationUnavailable', message: 'GPS perdu' });
    await controller.settled();
    expect(journal.trips.get('trip-1')?.entries.at(-1)).toMatchObject({
      kind: 'note',
      message: 'Suivi : locationUnavailable (GPS perdu)',
    });
  });
});

describe('TripController alarm', () => {
  it('remembers lost headphones', async () => {
    const { controller, player, journal } = await alarmingByZone();
    player.events.emit({ type: 'headphonesLost', at: T0 + 301_000 });
    expect(controller.getState()).toMatchObject({ headphonesLost: true });
    expect(journal.trips.get('trip-1')?.entries.at(-1)).toEqual({
      kind: 'headphonesLost',
      at: T0 + 301_000,
    });
  });

  it('stops everything when the user acknowledges', async () => {
    const { controller, clock, player, tracker, safetyNet, presenter, journal } =
      await alarmingByZone();
    clock.set(T0 + 310_000);
    await controller.acknowledge();
    expect(controller.getState()).toMatchObject({ phase: 'awake', acknowledgedAt: T0 + 310_000 });
    expect(player.playing).toBeNull();
    expect(tracker.session).toBeNull();
    expect(safetyNet.scheduled).toBeNull();
    expect(presenter.current).toBeNull();
    expect(journal.trips.get('trip-1')?.entries.at(-1)).toEqual({
      kind: 'acknowledged',
      at: T0 + 310_000,
    });
  });

  it('treats an alarm stopped natively as an acknowledgement', async () => {
    const { controller, tracker, player } = await alarmingByZone();
    // Arrêt depuis la notification ou l'écran natif, sans demande de JS.
    player.events.emit({ type: 'stopped', at: T0 + 320_000 });
    await controller.settled();
    expect(controller.getState()).toMatchObject({ phase: 'awake', acknowledgedAt: T0 + 320_000 });
    expect(tracker.session).toBeNull();
  });

  it('ignores the stop it asked for itself', async () => {
    const { controller, player } = await alarmingByZone();
    await controller.acknowledge();
    const awake = controller.getState();
    player.events.emit({ type: 'stopped', at: T0 + 400_000 });
    expect(controller.getState()).toBe(awake);
  });

  it('ignores a stop event older than the current alarm', async () => {
    const { controller, player } = await alarmingByZone();
    const alarming = controller.getState();
    player.events.emit({ type: 'stopped', at: T0 + 300_000 - STALE_STOP_TOLERANCE_MS - 1 });
    expect(controller.getState()).toBe(alarming);
  });

  it('ignores player events that do not concern the trip', async () => {
    const { controller, player } = await alarmingByZone();
    const alarming = controller.getState();
    player.events.emit({ type: 'started', at: T0 + 300_000 });
    player.events.emit({ type: 'stepReached', stepIndex: 1, at: T0 + 330_000 });
    expect(controller.getState()).toBe(alarming);
  });
});

describe('TripController.cancel', () => {
  it('stops the trip and journals it', async () => {
    const { controller, tracker, safetyNet, presenter, journal, ticker } = await started();
    await controller.cancel();
    expect(controller.getState().phase).toBe('cancelled');
    expect(tracker.session).toBeNull();
    expect(safetyNet.scheduled).toBeNull();
    expect(presenter.current).toBeNull();
    expect(journal.kinds('trip-1').at(-1)).toBe('cancelled');
    expect(ticker.active).toBe(false);
  });

  it('allows a new trip after going back home', async () => {
    const { controller } = await started();
    await controller.cancel();
    controller.reset();
    expect(controller.getState()).toEqual({ phase: 'idle' });
    expect((await controller.start(request, DEFAULT_ALARM_SETTINGS)).kind).toBe('started');
  });
});

describe('TripController.restore', () => {
  it('resumes a trip found on the native side with its session id', async () => {
    const { controller, tracker, journal, ticker } = setup();
    tracker.restorable = { sessionId: 'trip-42', plan, program, alarming: false };
    expect(await controller.restore()).toBe(true);
    expect(controller.getState()).toMatchObject({ phase: 'riding', plan });
    expect(tracker.session?.sessionId).toBe('trip-42');
    expect(journal.kinds('trip-42')).toEqual([]);
    expect(ticker.active).toBe(true);
  });

  it('resumes an alarm already ringing natively without playing it again', async () => {
    const { controller, tracker, player } = setup();
    tracker.restorable = { sessionId: 'trip-42', plan, program, alarming: true };
    await controller.restore();
    expect(controller.getState().phase).toBe('alarming');
    expect(player.playing).toBeNull();
  });

  it('does nothing without a trip to restore', async () => {
    const { controller } = setup();
    expect(await controller.restore()).toBe(false);
    expect(controller.getState()).toEqual({ phase: 'idle' });
  });

  it('does not restore over an active trip', async () => {
    const { controller, tracker } = await started();
    tracker.restorable = { sessionId: 'trip-42', plan, program, alarming: true };
    expect(await controller.restore()).toBe(false);
    expect(controller.getState().phase).toBe('riding');
  });
});

describe('TripController plumbing', () => {
  it('notifies subscribers of every state change until they unsubscribe', async () => {
    const { controller } = setup();
    const seen: TripState['phase'][] = [];
    const unsubscribe = controller.subscribe((state) => seen.push(state.phase));
    await controller.start(request, DEFAULT_ALARM_SETTINGS);
    await controller.cancel();
    unsubscribe();
    controller.reset();
    expect(seen).toEqual(['riding', 'cancelled']);
  });

  it('keeps executing commands after one fails and reports the failure', async () => {
    const tracker = new FakeTripTracker();
    tracker.start = () => Promise.reject(new Error('service refusé'));
    const onError = jest.fn();
    const { presenter, journal } = await started({ tracker, onError });
    expect(presenter.current?.phase).toBe('riding');
    expect(onError).toHaveBeenCalledWith(expect.any(Error), 'START_TRACKING');
    expect(journal.trips.get('trip-1')?.entries.at(-1)).toMatchObject({
      kind: 'note',
      message: 'Échec de START_TRACKING : service refusé',
    });
  });

  it('stops listening to the ports once disposed', async () => {
    const { controller, tracker, player, ticker } = await started();
    controller.dispose();
    expect(tracker.fixes.size).toBe(0);
    expect(tracker.nativeAlarms.size).toBe(0);
    expect(tracker.errors.size).toBe(0);
    expect(player.events.size).toBe(0);
    expect(ticker.active).toBe(false);
  });
});
