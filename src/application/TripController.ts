import {
  buildAlarmProgramForPlan,
  haversineMeters,
  hasBlockingWarning,
  nativeSafetyNetAt,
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
  type EpochMs,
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

import { timeoutTimer, type IdGenerator, type Ticker, type Timer } from './scheduling';

/** Fréquence des tics d'horloge pendant le trajet (échéance du filet JS). */
export const TICK_INTERVAL_MS: DurationMs = 5_000;

/**
 * Un événement 'stopped' daté de plus de ce délai avant le début de l'alarme courante
 * concerne une alarme précédente : il est ignoré.
 */
export const STALE_STOP_TOLERANCE_MS: DurationMs = 5_000;

/** Délai maximal d'une commande : un port bloqué ne doit pas figer la file. */
export const COMMAND_TIMEOUT_MS: DurationMs = 10_000;

/** Tentatives pour les commandes d'arrêt (un arrêt raté laisse sonner ou suivre). */
export const STOP_COMMAND_ATTEMPTS = 2;

const RETRIED_COMMANDS: ReadonlySet<TripCommand['type']> = new Set([
  'STOP_ALARM',
  'STOP_TRACKING',
  'CANCEL_SAFETY_NET',
]);

/** Commandes du lecteur : file à part, jamais derrière une mise à jour de statut bloquée. */
const ALARM_LANE_COMMANDS: ReadonlySet<TripCommand['type']> = new Set(['PLAY_ALARM', 'STOP_ALARM']);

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
  /** Minuterie des délais de commande (setTimeout par défaut). */
  readonly timer?: Timer;
  /** Appelé quand une commande échoue côté port (en plus du journal et des incidents). */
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
  /** Le suivi n'a pas pu démarrer : l'état est revenu à 'idle'. */
  | { readonly kind: 'startFailed'; readonly message: string }
  /** `cancel()` a été appelé pendant les vérifications avant départ. */
  | { readonly kind: 'cancelled' }
  /** Un trajet est déjà en cours. */
  | { readonly kind: 'busy' };

/** Incident à montrer à l'utilisateur pendant le trajet. */
export type TripIssue =
  | {
      readonly kind: 'trackingLost';
      readonly at: EpochMs;
      readonly code: TrackingError['code'];
      readonly message: string;
    }
  | { readonly kind: 'safetyNetNotScheduled'; readonly at: EpochMs; readonly message: string }
  | { readonly kind: 'alarmPlaybackFailed'; readonly at: EpochMs; readonly message: string }
  /**
   * Le trajet retrouvé au démarrage n'a pas pu reprendre son suivi : l'état est revenu à 'idle'
   * mais le filet natif a été conservé. Reste affiché jusqu'au prochain départ ou `dismissIssues()`.
   */
  | {
      readonly kind: 'restoreFailed';
      readonly at: EpochMs;
      readonly message: string;
      /** Heure du filet natif conservé, si connue. */
      readonly nativeSafetyNetAt: EpochMs | null;
    }
  | {
      readonly kind: 'commandFailed';
      readonly at: EpochMs;
      readonly command: TripCommand['type'];
      readonly message: string;
    };

/** Filet natif tel que le contrôleur le connaît. */
export interface SafetyNetState {
  /** 'unknown' : un trajet repris ou une commande échouée laisse un doute. */
  readonly status: 'scheduled' | 'notScheduled' | 'unknown';
  /** Heure du filet NATIF programmé (ou supposé l'être), pas l'échéance JS. */
  readonly nativeAt: EpochMs | null;
}

const NO_SAFETY_NET: SafetyNetState = { status: 'notScheduled', nativeAt: null };

/** Appelé à chaque changement d'état, d'incidents ou de filet (relire les accesseurs). */
export type TripStateListener = (state: TripState) => void;

type ActiveState = Extract<TripState, { phase: 'riding' | 'alarming' }>;

const isActive = (state: TripState): state is ActiveState =>
  state.phase === 'riding' || state.phase === 'alarming';

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

class CommandTimeoutError extends Error {
  constructor(command: TripCommand['type'], ms: DurationMs) {
    super(`${command} sans réponse après ${ms} ms`);
  }
}

type Lane = 'main' | 'alarm';

/**
 * Orchestration du trajet : fait tourner la machine à états du domaine,
 * exécute ses commandes sur les ports, relaie les événements natifs,
 * tient le journal de trajet et la liste des incidents.
 *
 * Les commandes s'exécutent dans l'ordre, sur deux files : le lecteur d'alarme
 * (PLAY/STOP) et le reste. Chaque commande a un délai maximal ; une erreur, même
 * synchrone, n'empêche jamais les suivantes de s'exécuter.
 */
export class TripController {
  private state: TripState = { phase: 'idle' };
  private issues: readonly TripIssue[] = [];
  private safetyNetState: SafetyNetState = NO_SAFETY_NET;
  private sessionId: string | null = null;
  private readonly lanes: Record<Lane, Promise<void>> = {
    main: Promise.resolve(),
    alarm: Promise.resolve(),
  };
  private stopTicker: Unsubscribe | null = null;
  private pendingStart: number | null = null;
  private startSequence = 0;
  private startFailure: unknown = null;
  private readonly listeners = new Set<TripStateListener>();
  private readonly subscriptions: Unsubscribe[];
  private readonly timer: Timer;

  constructor(private readonly deps: TripControllerDeps) {
    this.timer = deps.timer ?? timeoutTimer;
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

  /** Incidents du trajet en cours (vidés au départ suivant et au retour à l'accueil). */
  getIssues(): readonly TripIssue[] {
    return this.issues;
  }

  /** Filet natif programmé (heure native, pas l'échéance JS). */
  getSafetyNet(): SafetyNetState {
    return this.safetyNetState;
  }

  /** Efface les incidents affichés (y compris `restoreFailed`). */
  dismissIssues(): void {
    this.setIssues([]);
  }

  /** Abonnement aux changements d'état, d'incidents et de filet (pas d'appel immédiat). */
  subscribe(listener: TripStateListener): Unsubscribe {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Résolue quand toutes les commandes en file (y compris celles qu'elles entraînent) sont faites. */
  async settled(): Promise<void> {
    let main: Promise<void>;
    let alarm: Promise<void>;
    do {
      main = this.lanes.main;
      alarm = this.lanes.alarm;
      await Promise.all([main, alarm]);
    } while (main !== this.lanes.main || alarm !== this.lanes.alarm);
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

    const sequence = (this.startSequence += 1);
    this.pendingStart = sequence;
    const [route, volume, permissions] = await Promise.all([
      audio.current(),
      audio.mediaVolume(),
      this.permissionSnapshot(),
    ]);
    if (this.pendingStart !== sequence) return { kind: 'cancelled' };
    this.pendingStart = null;
    if (isActive(this.state)) return { kind: 'busy' };

    const warnings = preflightChecks(settings, route, volume, permissions);
    if (hasBlockingWarning(warnings)) return { kind: 'blocked', plan, warnings };
    if (requiresConfirmation(warnings) && options.confirmed !== true) {
      return { kind: 'needsConfirmation', plan, warnings };
    }

    const program = buildAlarmProgramForPlan(settings, route, plan);
    const now = clock.now();
    const sessionId = this.deps.newId();
    this.sessionId = sessionId;
    this.startFailure = null;
    this.setIssues([]);
    this.safely(() => this.deps.journal.startTrip(sessionId, now));
    this.journal({ kind: 'tripStarted', at: now, summary: summaryOf(plan) });
    this.dispatch({ type: 'START', plan, program, now });
    await this.settled();
    if (this.state.phase === 'idle' && this.startFailure !== null) {
      return { kind: 'startFailed', message: messageOf(this.startFailure) };
    }
    return { kind: 'started', plan, program, warnings };
  }

  /**
   * Au démarrage de l'app : reprend un trajet encore actif côté natif.
   * Renvoie true si un trajet est en cours après la reprise.
   */
  async restore(): Promise<boolean> {
    if (isActive(this.state)) return false;
    const restored = await this.deps.tracker.restore();
    if (restored === null || isActive(this.state)) return false;
    const now = this.deps.clock.now();
    this.sessionId = restored.sessionId;
    this.safely(() => {
      const known = this.deps.journal.list().some((t) => t.id === restored.sessionId);
      if (!known) this.deps.journal.startTrip(restored.sessionId, restored.plan.plannedAt);
    });
    this.journal({ kind: 'note', at: now, message: 'Trajet restauré au démarrage' });
    // Le filet natif a été programmé avant le redémarrage : on suppose qu'il l'est toujours.
    this.setSafetyNet({
      status: 'unknown',
      nativeAt: nativeSafetyNetAt(restored.plan.safetyNetAt, restored.plan.estimatedArrivalAt),
    });
    this.dispatch({
      type: 'RESTORE',
      plan: restored.plan,
      program: restored.program,
      alarming: restored.alarming,
      now,
    });
    await this.settled();
    return isActive(this.state);
  }

  async acknowledge(): Promise<void> {
    this.dispatch({ type: 'ACKNOWLEDGE', now: this.deps.clock.now() });
    await this.settled();
  }

  /** Annule le trajet, ou le départ en cours de vérification. */
  async cancel(): Promise<void> {
    this.pendingStart = null;
    this.dispatch({ type: 'CANCEL', now: this.deps.clock.now() });
    await this.settled();
  }

  /** Retour à l'accueil après un réveil ou une annulation. */
  reset(): void {
    this.dispatch({ type: 'RESET' });
    if (this.state.phase === 'idle') {
      this.setIssues(this.issues.filter((issue) => issue.kind === 'restoreFailed'));
    }
  }

  dispose(): void {
    for (const unsubscribe of this.subscriptions) unsubscribe();
    this.subscriptions.length = 0;
    this.syncTicker({ phase: 'idle' });
    this.listeners.clear();
  }

  // --- Événements entrants -------------------------------------------------

  private onFix(fix: LocationFix): void {
    const receivedAt = this.deps.clock.now();
    if (isActive(this.state)) {
      this.journal({
        kind: 'fix',
        at: receivedAt,
        fix,
        distanceToWakeMeters: haversineMeters(fix.position, this.state.plan.zone.center),
      });
    }
    this.dispatch({ type: 'LOCATION', fix, receivedAt });
    // Première position acceptée après une perte de suivi : l'incident est levé.
    if (isActive(this.state) && this.state.progress.lastFix === fix) {
      this.removeIssue('trackingLost');
    }
  }

  private onNativeAlarm(source: NativeAlarmSource, at: number): void {
    this.dispatch({ type: 'NATIVE_ALARM', source, now: at });
  }

  private onTrackingError(error: TrackingError): void {
    const at = this.deps.clock.now();
    this.journal({ kind: 'note', at, message: `Suivi : ${error.code} (${error.message})` });
    if (isActive(this.state)) {
      this.addIssue({ kind: 'trackingLost', at, code: error.code, message: error.message });
    }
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
    this.safely(() => this.journalTransition(previous, state, event));
    this.syncTicker(state);
    this.notify();
  }

  private notify(): void {
    for (const listener of [...this.listeners]) this.safely(() => listener(this.state));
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

  // --- Commandes -------------------------------------------------------------

  private enqueue(command: TripCommand, state: TripState): void {
    const effect = this.effectOf(command, state);
    const attempts = RETRIED_COMMANDS.has(command.type) ? STOP_COMMAND_ATTEMPTS : 1;
    const task = async (): Promise<void> => {
      let failure: unknown = null;
      for (let attempt = 0; attempt < attempts; attempt += 1) {
        try {
          await this.withTimeout(command.type, Promise.resolve().then(effect));
          this.safely(() => this.onCommandSucceeded(command));
          return;
        } catch (error) {
          failure = error;
        }
      }
      this.safely(() => this.onCommandFailed(command, failure));
    };
    const lane: Lane = ALARM_LANE_COMMANDS.has(command.type) ? 'alarm' : 'main';
    this.lanes[lane] = this.lanes[lane].then(task, task).catch(() => undefined);
  }

  private withTimeout(command: TripCommand['type'], work: Promise<void>): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const cancel = this.timer.after(COMMAND_TIMEOUT_MS, () =>
        reject(new CommandTimeoutError(command, COMMAND_TIMEOUT_MS)),
      );
      work.then(
        () => {
          cancel();
          resolve();
        },
        (error: unknown) => {
          cancel();
          reject(error);
        },
      );
    });
  }

  private onCommandSucceeded(command: TripCommand): void {
    if (command.type === 'PLAY_ALARM') {
      this.dispatch({ type: 'ALARM_STARTED', now: this.deps.clock.now() });
    } else if (command.type === 'SCHEDULE_SAFETY_NET') {
      this.setSafetyNet({ status: 'scheduled', nativeAt: command.at });
    } else if (command.type === 'CANCEL_SAFETY_NET') {
      this.setSafetyNet(NO_SAFETY_NET);
    }
  }

  private onCommandFailed(command: TripCommand, error: unknown): void {
    const at = this.deps.clock.now();
    const message = messageOf(error);
    this.journal({ kind: 'note', at, message: `Échec de ${command.type} : ${message}` });
    this.safely(() => this.deps.onError?.(error, command.type));
    switch (command.type) {
      case 'START_TRACKING':
        this.startFailure = error;
        if (this.state.phase === 'riding' && this.state.restored === true) {
          this.addIssue({
            kind: 'restoreFailed',
            at,
            message,
            nativeSafetyNetAt: this.safetyNetState.nativeAt,
          });
        } else {
          this.addIssue({ kind: 'commandFailed', at, command: command.type, message });
        }
        this.dispatch({ type: 'TRACKING_FAILED', now: at });
        break;
      case 'PLAY_ALARM':
        this.addIssue({ kind: 'alarmPlaybackFailed', at, message });
        this.dispatch({ type: 'ALARM_FAILED', now: at });
        break;
      case 'SCHEDULE_SAFETY_NET':
        this.addIssue({ kind: 'safetyNetNotScheduled', at, message });
        // Un filet déjà programmé avant cet échec peut subsister.
        this.setSafetyNet(
          this.safetyNetState.status === 'notScheduled'
            ? NO_SAFETY_NET
            : { status: 'unknown', nativeAt: this.safetyNetState.nativeAt },
        );
        break;
      case 'CANCEL_SAFETY_NET':
        this.addIssue({ kind: 'commandFailed', at, command: command.type, message });
        this.setSafetyNet({ status: 'unknown', nativeAt: this.safetyNetState.nativeAt });
        break;
      default:
        this.addIssue({ kind: 'commandFailed', at, command: command.type, message });
    }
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

  // --- Incidents et journal ----------------------------------------------------

  private setIssues(issues: readonly TripIssue[]): void {
    const unchanged =
      issues.length === this.issues.length && issues.every((issue, i) => issue === this.issues[i]);
    if (unchanged) return;
    this.issues = issues;
    this.notify();
  }

  /** Un incident par type : le plus récent remplace le précédent. */
  private addIssue(issue: TripIssue): void {
    this.setIssues([...this.issues.filter((i) => i.kind !== issue.kind), issue]);
  }

  private removeIssue(kind: TripIssue['kind']): void {
    this.setIssues(this.issues.filter((i) => i.kind !== kind));
  }

  private setSafetyNet(next: SafetyNetState): void {
    const current = this.safetyNetState;
    if (current.status === next.status && current.nativeAt === next.nativeAt) return;
    this.safetyNetState = next;
    this.notify();
  }

  /** Exécute sans jamais laisser une exception (journal, abonné, onError) remonter. */
  private safely(action: () => void): void {
    try {
      action();
    } catch {
      // Un observateur défaillant ne doit pas casser le trajet.
    }
  }

  private journal(entry: JournalEntry): void {
    const id = this.sessionId;
    if (id !== null) this.safely(() => this.deps.journal.append(id, entry));
  }

  private journalTransition(previous: TripState, next: TripState, event: TripEvent): void {
    if (
      previous.phase === 'riding' &&
      isActive(next) &&
      next.progress.reachedIndex > previous.progress.reachedIndex
    ) {
      const stop = next.plan.stops[next.progress.reachedIndex];
      this.journal({
        kind: 'progress',
        at:
          event.type === 'LOCATION'
            ? (event.receivedAt ?? event.fix.timestamp)
            : this.deps.clock.now(),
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
