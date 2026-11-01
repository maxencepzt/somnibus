import {
  buildAlarmProgramForPlan,
  haversineMeters,
  hasBlockingWarning,
  planTrip,
  preflightChecks,
  reduceTrip,
  requiresConfirmation,
  statusOfState,
  toTripStatus,
  type AlarmPlayer,
  type AlarmPlayerEvent,
  type AlarmProgram,
  type AlarmSettings,
  type AudioRouteMonitor,
  type Clock,
  type DurationMs,
  type JournalEntry,
  type LocationFix,
  type NativeAlarmSource,
  type PermissionKind,
  type PermissionSnapshot,
  type PermissionsGateway,
  type PlanError,
  type PreflightWarning,
  type SafetyNetScheduler,
  type TrackingError,
  type TransitNetwork,
  type TripCommand,
  type TripEvent,
  type TripJournalRepository,
  type TripPlan,
  type TripRequest,
  type TripState,
  type TripStatusPresenter,
  type TripTracker,
  type Unsubscribe,
} from '@/domain';

import type { IdGenerator, Ticker } from './scheduling';

/** Fréquence des tics d'horloge pendant le trajet (échéance du filet JS). */
export const TICK_INTERVAL_MS: DurationMs = 5_000;

/**
 * Un événement 'stopped' daté de plus de ce délai avant le début de l'alarme courante
 * concerne une alarme précédente : il est ignoré.
 */
export const STALE_STOP_TOLERANCE_MS: DurationMs = 5_000;

/** Permissions lues pour les contrôles avant départ. */
const PREFLIGHT_PERMISSIONS: readonly PermissionKind[] = [
  'locationForeground',
  'locationAlways',
  'notifications',
  'alarms',
  'exactAlarm',
  'fullScreenIntent',
  'batteryOptimization',
];

export interface TripControllerDeps {
  readonly network: TransitNetwork;
  readonly tracker: TripTracker;
  readonly player: AlarmPlayer;
  readonly audio: AudioRouteMonitor;
  readonly safetyNet: SafetyNetScheduler;
  readonly presenter: TripStatusPresenter;
  readonly permissions: PermissionsGateway;
  readonly journal: TripJournalRepository;
  readonly clock: Clock;
  readonly ticker: Ticker;
  readonly newId: IdGenerator;
  /** Appelé quand une commande échoue côté port (en plus du journal). */
  readonly onError?: (error: unknown, command: TripCommand['type']) => void;
}

export interface StartOptions {
  /** L'utilisateur a choisi « Partir quand même » sur la feuille de contrôle. */
  readonly confirmed?: boolean;
}

export type StartOutcome =
  /** Trajet démarré ; `warnings` ne contient que des informations. */
  | {
      readonly kind: 'started';
      readonly plan: TripPlan;
      readonly program: AlarmProgram;
      readonly warnings: readonly PreflightWarning[];
    }
  /** Au moins un avertissement à confirmer : rappeler `start` avec `{ confirmed: true }`. */
  | {
      readonly kind: 'needsConfirmation';
      readonly plan: TripPlan;
      readonly warnings: readonly PreflightWarning[];
    }
  /** Problème bloquant (localisation) : impossible de partir. */
  | {
      readonly kind: 'blocked';
      readonly plan: TripPlan;
      readonly warnings: readonly PreflightWarning[];
    }
  | { readonly kind: 'planError'; readonly error: PlanError }
  /** Un trajet est déjà en cours. */
  | { readonly kind: 'busy' };

export type TripStateListener = (state: TripState) => void;

type ActiveState = Extract<TripState, { phase: 'riding' | 'alarming' }>;

const isActive = (state: TripState): state is ActiveState =>
  state.phase === 'riding' || state.phase === 'alarming';

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Orchestration du trajet : fait tourner la machine à états du domaine,
 * exécute ses commandes sur les ports (dans l'ordre, une à la fois),
 * relaie les événements natifs et tient le journal de trajet.
 */
export class TripController {
  private state: TripState = { phase: 'idle' };
  private sessionId: string | null = null;
  private queue: Promise<void> = Promise.resolve();
  private stopTicker: Unsubscribe | null = null;
  private readonly listeners = new Set<TripStateListener>();
  private readonly subscriptions: Unsubscribe[];

  constructor(private readonly deps: TripControllerDeps) {
    this.subscriptions = [
      deps.tracker.onFix((fix) => this.onFix(fix)),
      deps.tracker.onNativeAlarm((e) => this.onNativeAlarm(e.source, e.at)),
      deps.tracker.onError((e) => this.onTrackingError(e)),
      deps.player.onEvent((e) => this.onPlayerEvent(e)),
    ];
  }

  getState(): TripState {
    return this.state;
  }

  /** Abonnement aux changements d'état (pas d'appel immédiat : lire `getState`). */
  subscribe(listener: TripStateListener): Unsubscribe {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Résolue quand toutes les commandes en file ont été exécutées. */
  settled(): Promise<void> {
    return this.queue;
  }

  async start(
    request: TripRequest,
    settings: AlarmSettings,
    options: StartOptions = {},
  ): Promise<StartOutcome> {
    if (isActive(this.state)) return { kind: 'busy' };
    const { network, audio, clock } = this.deps;

    const planned = planTrip(network, request, clock.now());
    if (!planned.ok) return { kind: 'planError', error: planned.error };
    const plan = planned.value;

    const [route, volume, permissions] = await Promise.all([
      audio.current(),
      audio.mediaVolume(),
      this.permissionSnapshot(),
    ]);
    const warnings = preflightChecks(settings, route, volume, permissions);
    if (hasBlockingWarning(warnings)) return { kind: 'blocked', plan, warnings };
    if (requiresConfirmation(warnings) && options.confirmed !== true) {
      return { kind: 'needsConfirmation', plan, warnings };
    }
    if (isActive(this.state)) return { kind: 'busy' };

    const program = buildAlarmProgramForPlan(settings, route, plan);
    const now = clock.now();
    this.sessionId = this.deps.newId();
    this.deps.journal.startTrip(this.sessionId, now);
    this.journal({ kind: 'tripStarted', at: now, summary: summaryOf(plan) });
    this.dispatch({ type: 'START', plan, program, now });
    await this.settled();
    return { kind: 'started', plan, program, warnings };
  }

  /** Au démarrage de l'app : reprend un trajet encore actif côté natif. */
  async restore(): Promise<boolean> {
    if (isActive(this.state)) return false;
    const restored = await this.deps.tracker.restore();
    if (restored === null || isActive(this.state)) return false;
    this.sessionId = restored.sessionId;
    this.dispatch({
      type: 'RESTORE',
      plan: restored.plan,
      program: restored.program,
      alarming: restored.alarming,
      now: this.deps.clock.now(),
    });
    await this.settled();
    return true;
  }

  async acknowledge(): Promise<void> {
    this.dispatch({ type: 'ACKNOWLEDGE', now: this.deps.clock.now() });
    await this.settled();
  }

  async cancel(): Promise<void> {
    this.dispatch({ type: 'CANCEL', now: this.deps.clock.now() });
    await this.settled();
  }

  /** Retour à l'accueil après un réveil ou une annulation. */
  reset(): void {
    this.dispatch({ type: 'RESET' });
  }

  dispose(): void {
    for (const unsubscribe of this.subscriptions) unsubscribe();
    this.subscriptions.length = 0;
    this.syncTicker({ phase: 'idle' });
    this.listeners.clear();
  }

  // --- Événements entrants -------------------------------------------------

  private onFix(fix: LocationFix): void {
    if (isActive(this.state)) {
      this.journal({
        kind: 'fix',
        at: fix.timestamp,
        fix,
        distanceToWakeMeters: haversineMeters(fix.position, this.state.plan.zone.center),
      });
    }
    this.dispatch({ type: 'LOCATION', fix });
  }

  private onNativeAlarm(source: NativeAlarmSource, at: number): void {
    this.dispatch({ type: 'NATIVE_ALARM', source, now: at });
  }

  private onTrackingError(error: TrackingError): void {
    this.journal({
      kind: 'note',
      at: this.deps.clock.now(),
      message: `Suivi : ${error.code} (${error.message})`,
    });
  }

  private onPlayerEvent(event: AlarmPlayerEvent): void {
    if (event.type === 'headphonesLost') {
      this.dispatch({ type: 'HEADPHONES_LOST', now: event.at });
    } else if (
      event.type === 'stopped' &&
      this.state.phase === 'alarming' &&
      event.at >= this.state.alarmStartedAt - STALE_STOP_TOLERANCE_MS
    ) {
      // Alarme coupée côté natif (notification, écran d'alarme) : l'utilisateur est réveillé.
      this.dispatch({ type: 'ACKNOWLEDGE', now: event.at });
    }
  }

  // --- Machine à états -----------------------------------------------------

  private dispatch(event: TripEvent): void {
    const previous = this.state;
    const { state, commands } = reduceTrip(previous, event);
    for (const command of commands) this.enqueue(command, state);
    if (state === previous) return;
    this.state = state;
    this.journalTransition(previous, state, event);
    this.syncTicker(state);
    for (const listener of [...this.listeners]) listener(state);
  }

  private syncTicker(state: TripState): void {
    if (state.phase === 'riding' && this.stopTicker === null) {
      this.stopTicker = this.deps.ticker.every(TICK_INTERVAL_MS, () =>
        this.dispatch({ type: 'TICK', now: this.deps.clock.now() }),
      );
    } else if (state.phase !== 'riding' && this.stopTicker !== null) {
      this.stopTicker();
      this.stopTicker = null;
    }
  }

  private enqueue(command: TripCommand, state: TripState): void {
    const effect = this.effectOf(command, state);
    this.queue = this.queue.then(() =>
      effect().catch((error: unknown) => {
        this.journal({
          kind: 'note',
          at: this.deps.clock.now(),
          message: `Échec de ${command.type} : ${messageOf(error)}`,
        });
        this.deps.onError?.(error, command.type);
      }),
    );
  }

  private effectOf(command: TripCommand, state: TripState): () => Promise<void> {
    const { tracker, player, safetyNet, presenter } = this.deps;
    switch (command.type) {
      case 'START_TRACKING': {
        const session = {
          sessionId: this.sessionId ?? this.deps.newId(),
          plan: command.plan,
          program: command.program,
          status: statusOfState(state) ?? toTripStatus(command.plan, 0, 'riding'),
        };
        return () => tracker.start(session);
      }
      case 'STOP_TRACKING':
        return () => tracker.stop();
      case 'PLAY_ALARM':
        return () => player.play(command.program);
      case 'STOP_ALARM':
        return () => player.stop();
      case 'SCHEDULE_SAFETY_NET':
        return () => safetyNet.schedule(command.at, command.title, command.body);
      case 'CANCEL_SAFETY_NET':
        return () => safetyNet.cancel();
      case 'SHOW_STATUS':
        return () => presenter.show(command.status);
      case 'UPDATE_STATUS':
        return () => presenter.update(command.status);
      case 'END_STATUS':
        return () => presenter.end();
    }
  }

  // --- Journal ---------------------------------------------------------------

  private journal(entry: JournalEntry): void {
    if (this.sessionId !== null) this.deps.journal.append(this.sessionId, entry);
  }

  private journalTransition(previous: TripState, next: TripState, event: TripEvent): void {
    if (
      next.phase === 'riding' &&
      previous.phase === 'riding' &&
      next.progress.reachedIndex > previous.progress.reachedIndex
    ) {
      const stop = next.plan.stops[next.progress.reachedIndex];
      this.journal({
        kind: 'progress',
        at: next.progress.lastFix?.timestamp ?? this.deps.clock.now(),
        reachedIndex: next.progress.reachedIndex,
        stationName: stop?.name ?? '',
      });
    }
    if (next.phase === 'alarming' && previous.phase !== 'alarming') {
      this.journal({ kind: 'alarm', at: next.alarmStartedAt, trigger: next.trigger });
    }
    if (event.type === 'HEADPHONES_LOST' && next.phase === 'alarming') {
      this.journal({ kind: 'headphonesLost', at: event.now });
    }
    if (next.phase === 'awake') this.journal({ kind: 'acknowledged', at: next.acknowledgedAt });
    if (next.phase === 'cancelled') this.journal({ kind: 'cancelled', at: next.cancelledAt });
  }

  private async permissionSnapshot(): Promise<PermissionSnapshot> {
    const statuses = await Promise.all(
      PREFLIGHT_PERMISSIONS.map((kind) => this.deps.permissions.status(kind)),
    );
    return Object.fromEntries(PREFLIGHT_PERMISSIONS.map((kind, i) => [kind, statuses[i]]));
  }
}

function summaryOf(plan: TripPlan): string {
  const origin = plan.stops[0]?.name ?? '?';
  const destination = plan.stops[plan.stops.length - 1]?.name ?? '?';
  const wake = plan.stops[plan.wakeIndex]?.name ?? '?';
  return `${plan.line.shortName} ${origin} → ${destination}, réveil à ${wake}`;
}
