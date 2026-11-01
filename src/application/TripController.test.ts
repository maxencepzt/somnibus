import {
  FakeAlarmPlayer,
  FakeAudioRouteMonitor,
  FakeClock,
  FakePermissionsGateway,
  FakeSafetyNetScheduler,
  FakeTripStatusPresenter,
  FakeTripTracker,
  InMemoryTripJournalRepository,
} from '@/adapters/fake';
import {
  ALARM_FAILED_SAFETY_NET_DELAY_MS,
  buildAlarmProgramForPlan,
  DEFAULT_ALARM_SETTINGS,
  nativeSafetyNetAt,
  type JournalEntry,
  type LocationFix,
  type PermissionKind,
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

import type { Ticker, Timer } from './scheduling';
import {
  COMMAND_TIMEOUT_MS,
  STALE_STOP_TOLERANCE_MS,
  TICK_INTERVAL_MS,
  TripController,
  type TripControllerDeps,
} from './TripController';

class TestJournal extends InMemoryTripJournalRepository {
  entries(id: string): readonly JournalEntry[] {
    return this.list().find((t) => t.id === id)?.entries ?? [];
  }
  kinds(id: string): string[] {
    return this.entries(id).map((e) => e.kind);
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

class FakeTimer implements Timer {
  readonly pending = new Map<number, { ms: number; callback: () => void }>();
  private next = 0;
  after(ms: number, callback: () => void): Unsubscribe {
    const id = (this.next += 1);
    this.pending.set(id, { ms, callback });
    return () => this.pending.delete(id);
  }
  fireAll(): void {
    for (const [id, { callback }] of [...this.pending]) {
      this.pending.delete(id);
      callback();
    }
  }
}

const ALL_GRANTED: PermissionKind[] = [
  'locationForeground',
  'locationAlways',
  'notifications',
  'alarms',
];

const NOT_APPLICABLE: PermissionKind[] = ['exactAlarm', 'fullScreenIntent', 'batteryOptimization'];

interface TestDeps extends TripControllerDeps {
  readonly tracker: FakeTripTracker;
  readonly player: FakeAlarmPlayer;
  readonly audio: FakeAudioRouteMonitor;
  readonly safetyNet: FakeSafetyNetScheduler;
  readonly presenter: FakeTripStatusPresenter;
  readonly permissions: FakePermissionsGateway;
  readonly journal: TestJournal;
  readonly clock: FakeClock;
  readonly ticker: FakeTicker;
  readonly timer: FakeTimer;
}

const setup = (overrides: Partial<TestDeps> = {}) => {
  const permissions = new FakePermissionsGateway();
  for (const kind of ALL_GRANTED) permissions.statuses.set(kind, 'granted');
  // Appareil iOS : les permissions propres à Android ne s'appliquent pas.
  for (const kind of NOT_APPLICABLE) permissions.statuses.set(kind, 'notApplicable');
  let ids = 0;
  const deps: TestDeps = {
    network: metroNetwork(),
    tracker: new FakeTripTracker(),
    player: new FakeAlarmPlayer(),
    audio: new FakeAudioRouteMonitor(HEADPHONES, 0.6),
    safetyNet: new FakeSafetyNetScheduler(),
    presenter: new FakeTripStatusPresenter(),
    permissions,
    journal: new TestJournal(),
    clock: new FakeClock(T0),
    ticker: new FakeTicker(),
    timer: new FakeTimer(),
    newId: () => `trip-${(ids += 1)}`,
    ...overrides,
  };
  const controller = new TripController(deps);
  /** Position reçue à son propre horodatage. */
  const emitFix = async (f: LocationFix) => {
    deps.clock.set(f.timestamp);
    deps.tracker.fixes.emit(f);
    await controller.settled();
  };
  return { controller, emitFix, ...deps };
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

const alarmingByZone = async (overrides: Partial<TestDeps> = {}) => {
  const env = await started(overrides);
  await env.emitFix(fix(at(2_500), T0 + 300_000));
  return env;
};

/** Laisse passer les microtâches sans attendre une file éventuellement bloquée. */
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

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
      at: nativeSafetyNetAt(plan.safetyNetAt, plan.estimatedArrivalAt),
      title: 'Descends à m5',
      body: 'Dans 1 arrêt',
    });
    expect(presenter.current).toMatchObject({ phase: 'riding', wakeStationName: 'm4' });
    expect(journal.list()[0]?.startedAt).toBe(T0);
    expect(journal.kinds('trip-1')).toEqual(['tripStarted']);
    expect(ticker.active).toBe(true);
    expect(ticker.lastInterval).toBe(TICK_INTERVAL_MS);
    expect(controller.getIssues()).toEqual([]);
  });

  it('asks for confirmation when the alarm will only vibrate for lack of headphones', async () => {
    const { controller, tracker } = setup({
      audio: new FakeAudioRouteMonitor(NO_HEADPHONES, 0.6),
    });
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
    const { controller, tracker } = setup({
      audio: new FakeAudioRouteMonitor(NO_HEADPHONES, 0.6),
    });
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

  it('does not start when cancelled during the departure checks', async () => {
    const { controller, tracker } = setup();
    const pending = controller.start(request, DEFAULT_ALARM_SETTINGS);
    await controller.cancel();
    expect(await pending).toEqual({ kind: 'cancelled' });
    expect(controller.getState()).toEqual({ phase: 'idle' });
    expect(tracker.startCount).toBe(0);
  });

  it('reports a tracking start failure and goes back to idle', async () => {
    const tracker = new FakeTripTracker();
    tracker.start = () => Promise.reject(new Error('service refusé'));
    const onError = jest.fn();
    const { controller, safetyNet, presenter, journal } = setup({ tracker, onError });
    const outcome = await controller.start(request, DEFAULT_ALARM_SETTINGS);
    expect(outcome).toEqual({ kind: 'startFailed', message: 'service refusé' });
    expect(controller.getState()).toEqual({ phase: 'idle' });
    expect(safetyNet.scheduled).toBeNull();
    expect(presenter.current).toBeNull();
    expect(onError).toHaveBeenCalledWith(expect.any(Error), 'START_TRACKING');
    expect(journal.entries('trip-1')).toContainEqual(
      expect.objectContaining({
        kind: 'note',
        message: 'Échec de START_TRACKING : service refusé',
      }),
    );
    expect(controller.getIssues()).toMatchObject([
      { kind: 'commandFailed', command: 'START_TRACKING' },
    ]);
  });
});

describe('TripController during the ride', () => {
  it('follows progress, updates the status and reschedules the safety net', async () => {
    const { controller, presenter, safetyNet, journal, emitFix } = await started();
    await emitFix(fix(at(1_450), T0 + 200_000));

    expect(presenter.current?.stopsBeforeWake).toBe(2);
    const state = controller.getState();
    if (state.phase !== 'riding') throw new Error('riding attendu');
    expect(state.safetyNetAt).toBeGreaterThan(plan.safetyNetAt);
    expect(safetyNet.scheduled?.at).toBeGreaterThan(state.safetyNetAt);
    expect(journal.kinds('trip-1')).toEqual(['tripStarted', 'fix', 'progress']);
    expect(journal.entries('trip-1')[2]).toEqual({
      kind: 'progress',
      at: T0 + 200_000,
      reachedIndex: 2,
      stationName: 'm2',
    });
  });

  it('journals every fix with its reception time and distance to the wake stop', async () => {
    const { controller, tracker, clock, journal } = await started();
    const f = fix(at(300), T0 + 30_000);
    clock.set(T0 + 31_000);
    tracker.fixes.emit(f);
    await controller.settled();
    expect(journal.entries('trip-1')[1]).toEqual({
      kind: 'fix',
      at: T0 + 31_000,
      fix: f,
      distanceToWakeMeters: expect.closeTo(2_500, -1),
    });
  });

  it('is not blocked by a fix dated in the future', async () => {
    const { controller, tracker, clock, emitFix } = await started();
    clock.set(T0 + 60_000);
    tracker.fixes.emit(fix(at(300), T0 + 3_600_000));
    await emitFix(fix(at(1_450), T0 + 200_000));
    expect(controller.getState()).toMatchObject({ progress: { reachedIndex: 2 } });
  });

  it('rings when entering the wake zone and cancels the native net once playing', async () => {
    const { controller, player, safetyNet, presenter, journal, ticker } = await alarmingByZone();
    expect(controller.getState()).toMatchObject({ phase: 'alarming', trigger: 'zone' });
    expect(player.playing).toEqual(program);
    expect(safetyNet.scheduled).toBeNull();
    expect(presenter.current?.phase).toBe('alarming');
    expect(journal.kinds('trip-1')).toEqual(['tripStarted', 'fix', 'progress', 'alarm']);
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

  it('follows a native geofence alarm without playing it again', async () => {
    const { controller, tracker, player, safetyNet, journal } = await started();
    tracker.nativeAlarms.emit({ source: 'geofence', at: T0 + 300_000 });
    await controller.settled();
    expect(controller.getState()).toMatchObject({ phase: 'alarming', trigger: 'nativeGeofence' });
    expect(player.playing).toBeNull();
    expect(safetyNet.scheduled).toBeNull();
    expect(journal.entries('trip-1').at(-1)).toEqual({
      kind: 'alarm',
      at: T0 + 300_000,
      trigger: 'nativeGeofence',
    });
  });

  it('leaves the native safety net ringing when it is what woke the user', async () => {
    const { controller, tracker, safetyNet } = await started();
    const scheduled = safetyNet.scheduled;
    tracker.nativeAlarms.emit({ source: 'safetyNet', at: T0 + 500_000 });
    await controller.settled();
    expect(controller.getState()).toMatchObject({ trigger: 'nativeSafetyNet' });
    expect(safetyNet.scheduled).toBe(scheduled);
  });

  it('reports tracking errors as issues and in the journal', async () => {
    const { controller, tracker, journal } = await started();
    const seen = jest.fn();
    controller.subscribe(seen);
    tracker.errors.emit({ code: 'locationUnavailable', message: 'GPS perdu' });
    expect(journal.entries('trip-1').at(-1)).toMatchObject({
      kind: 'note',
      message: 'Suivi : locationUnavailable (GPS perdu)',
    });
    expect(controller.getIssues()).toMatchObject([
      { kind: 'trackingLost', code: 'locationUnavailable', message: 'GPS perdu' },
    ]);
    expect(seen).toHaveBeenCalled();
  });

  it('ignores tracking errors outside a trip', () => {
    const { controller, tracker } = setup();
    tracker.errors.emit({ code: 'serviceStopped', message: 'arrêté' });
    expect(controller.getIssues()).toEqual([]);
  });
});

describe('TripController alarm', () => {
  it('remembers lost headphones', async () => {
    const { controller, player, journal } = await alarmingByZone();
    player.events.emit({ type: 'headphonesLost', at: T0 + 301_000 });
    expect(controller.getState()).toMatchObject({ headphonesLost: true });
    expect(journal.entries('trip-1').at(-1)).toEqual({ kind: 'headphonesLost', at: T0 + 301_000 });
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
    expect(journal.entries('trip-1').at(-1)).toEqual({ kind: 'acknowledged', at: T0 + 310_000 });
  });

  it('treats an alarm stopped natively as an acknowledgement', async () => {
    const { controller, tracker, player } = await alarmingByZone();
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

  it('brings the native safety net forward when the alarm cannot play', async () => {
    const player = new FakeAlarmPlayer();
    player.play = () => Promise.reject(new Error('session audio refusée'));
    const { controller, safetyNet } = await alarmingByZone({ player });
    expect(controller.getState()).toMatchObject({ phase: 'alarming', playbackFailed: true });
    expect(safetyNet.scheduled?.at).toBe(T0 + 300_000 + ALARM_FAILED_SAFETY_NET_DELAY_MS);
    expect(controller.getIssues()).toMatchObject([
      { kind: 'alarmPlaybackFailed', message: 'session audio refusée' },
    ]);
  });
});

describe('TripController command queue', () => {
  it('keeps running commands after a port throws synchronously', async () => {
    const presenter = new FakeTripStatusPresenter();
    presenter.update = () => {
      throw new Error('statut cassé');
    };
    const { controller, player, safetyNet } = await alarmingByZone({ presenter });
    expect(player.playing).toEqual(program);
    expect(safetyNet.scheduled).toBeNull();
    expect(controller.getIssues()).toMatchObject([
      { kind: 'commandFailed', command: 'UPDATE_STATUS', message: 'statut cassé' },
    ]);
  });

  it('survives a journal and an error callback that throw', async () => {
    const journal = new TestJournal();
    journal.append = () => {
      throw new Error('disque plein');
    };
    const presenter = new FakeTripStatusPresenter();
    presenter.update = () => Promise.reject(new Error('statut cassé'));
    const onError = () => {
      throw new Error('rapport cassé');
    };
    const { controller, player } = await alarmingByZone({ journal, presenter, onError });
    expect(controller.getState().phase).toBe('alarming');
    expect(player.playing).toEqual(program);
  });

  it('retries stop commands once', async () => {
    const tracker = new FakeTripTracker();
    const stop = tracker.stop.bind(tracker);
    let failures = 1;
    tracker.stop = () => (failures-- > 0 ? Promise.reject(new Error('occupé')) : stop());
    const { controller } = await alarmingByZone({ tracker });
    await controller.acknowledge();
    expect(tracker.session).toBeNull();
    expect(controller.getIssues()).toEqual([]);
  });

  it('reports a stop command that keeps failing', async () => {
    const safetyNet = new FakeSafetyNetScheduler();
    safetyNet.cancel = () => Promise.reject(new Error('AlarmKit indisponible'));
    const { controller } = await started({ safetyNet });
    await controller.cancel();
    expect(controller.getIssues()).toMatchObject([
      { kind: 'commandFailed', command: 'CANCEL_SAFETY_NET' },
    ]);
  });

  it('reports a safety net that could not be scheduled', async () => {
    const safetyNet = new FakeSafetyNetScheduler();
    safetyNet.schedule = () => Promise.reject(new Error('alarme exacte refusée'));
    const { controller } = await started({ safetyNet });
    expect(controller.getIssues()).toMatchObject([{ kind: 'safetyNetNotScheduled' }]);
  });

  it('plays the alarm even while a status update hangs, then times the update out', async () => {
    const presenter = new FakeTripStatusPresenter();
    const { controller, player, timer, clock, tracker } = await started({ presenter });
    presenter.update = () => new Promise<void>(() => undefined);
    clock.set(T0 + 300_000);
    tracker.fixes.emit(fix(at(2_500), T0 + 300_000));
    await flush();
    expect(player.playing).toEqual(program);

    const hung = [...timer.pending.values()];
    expect(hung.map((t) => t.ms)).toContain(COMMAND_TIMEOUT_MS);
    timer.fireAll();
    await controller.settled();
    expect(controller.getIssues()).toMatchObject([
      { kind: 'commandFailed', command: 'UPDATE_STATUS' },
    ]);
  });
});

describe('TripController.cancel and reset', () => {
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

  it('makes sure the player is stopped and clears issues when going back home', async () => {
    const { controller, player, tracker } = await started();
    tracker.errors.emit({ code: 'locationUnavailable', message: 'GPS perdu' });
    await controller.cancel();
    const stop = jest.spyOn(player, 'stop');
    controller.reset();
    await controller.settled();
    expect(stop).toHaveBeenCalled();
    expect(controller.getState()).toEqual({ phase: 'idle' });
    expect(controller.getIssues()).toEqual([]);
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
    expect(journal.list()[0]).toMatchObject({ id: 'trip-42', startedAt: plan.plannedAt });
    expect(journal.kinds('trip-42')).toEqual(['note']);
    expect(ticker.active).toBe(true);
  });

  it('keeps the journal of a trip it already knows', async () => {
    const { controller, tracker, journal } = setup();
    journal.startTrip('trip-42', T0);
    journal.append('trip-42', { kind: 'tripStarted', at: T0, summary: 'avant' });
    tracker.restorable = { sessionId: 'trip-42', plan, program, alarming: false };
    await controller.restore();
    expect(journal.kinds('trip-42')).toEqual(['tripStarted', 'note']);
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
    const unsubscribe = controller.subscribe((state) => {
      if (seen.at(-1) !== state.phase) seen.push(state.phase);
    });
    await controller.start(request, DEFAULT_ALARM_SETTINGS);
    await controller.cancel();
    unsubscribe();
    controller.reset();
    expect(seen).toEqual(['riding', 'cancelled']);
  });

  it('keeps notifying other subscribers when one throws', async () => {
    const { controller } = setup();
    controller.subscribe(() => {
      throw new Error('écran cassé');
    });
    const seen = jest.fn();
    controller.subscribe(seen);
    await controller.start(request, DEFAULT_ALARM_SETTINGS);
    expect(seen).toHaveBeenCalled();
    expect(controller.getState().phase).toBe('riding');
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

  it('uses real timers by default', async () => {
    const { timer: _timer, ...deps } = setup();
    const controller = new TripController(deps);
    expect((await controller.start(request, DEFAULT_ALARM_SETTINGS)).kind).toBe('started');
    controller.dispose();
  });
});

describe('TripController safety net state', () => {
  it('starts with no safety net', () => {
    expect(setup().controller.getSafetyNet()).toEqual({ status: 'notScheduled', nativeAt: null });
  });

  it('reports the native time actually scheduled, then its cancellation', async () => {
    const { controller } = await started();
    expect(controller.getSafetyNet()).toEqual({
      status: 'scheduled',
      nativeAt: nativeSafetyNetAt(plan.safetyNetAt, plan.estimatedArrivalAt),
    });
    const seen = jest.fn();
    controller.subscribe(seen);
    await controller.cancel();
    expect(controller.getSafetyNet()).toEqual({ status: 'notScheduled', nativeAt: null });
    expect(seen).toHaveBeenCalled();
  });

  it('follows rescheduling as progress advances', async () => {
    const { controller, safetyNet, emitFix } = await started();
    await emitFix(fix(at(1_450), T0 + 200_000));
    expect(controller.getSafetyNet()).toEqual({
      status: 'scheduled',
      nativeAt: safetyNet.scheduled?.at,
    });
  });

  it('says it is not scheduled when scheduling fails at departure', async () => {
    const safetyNet = new FakeSafetyNetScheduler();
    safetyNet.schedule = () => Promise.reject(new Error('refusé'));
    const { controller } = await started({ safetyNet });
    expect(controller.getSafetyNet()).toEqual({ status: 'notScheduled', nativeAt: null });
  });

  it('becomes unknown when a reschedule or a cancellation fails', async () => {
    const safetyNet = new FakeSafetyNetScheduler();
    const { controller, emitFix } = await started({ safetyNet });
    const first = controller.getSafetyNet().nativeAt;
    safetyNet.schedule = () => Promise.reject(new Error('refusé'));
    await emitFix(fix(at(1_450), T0 + 200_000));
    expect(controller.getSafetyNet()).toEqual({ status: 'unknown', nativeAt: first });

    safetyNet.cancel = () => Promise.reject(new Error('refusé'));
    await controller.cancel();
    expect(controller.getSafetyNet()).toEqual({ status: 'unknown', nativeAt: first });
  });

  it('assumes the native net planned before a restart is still there', async () => {
    const { controller, tracker } = setup();
    tracker.restorable = { sessionId: 'trip-42', plan, program, alarming: false };
    await controller.restore();
    expect(controller.getSafetyNet()).toEqual({
      status: 'unknown',
      nativeAt: nativeSafetyNetAt(plan.safetyNetAt, plan.estimatedArrivalAt),
    });
  });
});

describe('TripController failed restore', () => {
  const failingRestore = () => {
    const tracker = new FakeTripTracker();
    tracker.restorable = { sessionId: 'trip-42', plan, program, alarming: false };
    tracker.start = () => Promise.reject(new Error('service refusé'));
    const safetyNet = new FakeSafetyNetScheduler();
    safetyNet.scheduled = { at: plan.safetyNetAt + 15_000, title: 't', body: 'b' };
    return setup({ tracker, safetyNet });
  };

  it('goes back to idle but keeps the native safety net and reports it', async () => {
    const env = failingRestore();
    const stop = jest.spyOn(env.tracker, 'stop');
    expect(await env.controller.restore()).toBe(false);
    expect(env.controller.getState()).toEqual({ phase: 'idle' });
    expect(env.safetyNet.scheduled?.at).toBe(plan.safetyNetAt + 15_000);
    expect(stop).not.toHaveBeenCalled();
    expect(env.controller.getIssues()).toEqual([
      {
        kind: 'restoreFailed',
        at: T0,
        message: 'service refusé',
        nativeSafetyNetAt: nativeSafetyNetAt(plan.safetyNetAt, plan.estimatedArrivalAt),
      },
    ]);
  });

  it('keeps the issue after going home, until the next start or an explicit dismissal', async () => {
    const env = failingRestore();
    await env.controller.restore();
    env.controller.reset();
    expect(env.controller.getIssues().map((i) => i.kind)).toEqual(['restoreFailed']);
    env.controller.dismissIssues();
    expect(env.controller.getIssues()).toEqual([]);

    await env.controller.restore();
    env.tracker.start = FakeTripTracker.prototype.start.bind(env.tracker);
    expect(env.controller.getIssues().map((i) => i.kind)).toEqual(['restoreFailed']);
    await env.controller.start(request, DEFAULT_ALARM_SETTINGS);
    expect(env.controller.getIssues()).toEqual([]);
  });
});

describe('TripController issues', () => {
  it('keeps only the most recent issue of each kind', async () => {
    const { controller, tracker, clock } = await started();
    tracker.errors.emit({ code: 'locationUnavailable', message: 'GPS perdu' });
    clock.set(T0 + 10_000);
    tracker.errors.emit({ code: 'serviceStopped', message: 'service arrêté' });
    expect(controller.getIssues()).toEqual([
      { kind: 'trackingLost', at: T0 + 10_000, code: 'serviceStopped', message: 'service arrêté' },
    ]);
  });

  it('clears a tracking loss at the first fix accepted after it', async () => {
    const { controller, tracker, emitFix } = await started();
    await emitFix(fix(at(300), T0 + 60_000));
    tracker.errors.emit({ code: 'locationUnavailable', message: 'GPS perdu' });
    await emitFix(fix(at(400), T0 + 60_000 - 31_000));
    expect(controller.getIssues().map((i) => i.kind)).toEqual(['trackingLost']);
    await emitFix(fix(at(500), T0 + 70_000));
    expect(controller.getIssues()).toEqual([]);
  });
});
