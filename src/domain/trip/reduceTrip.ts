import type { AlarmProgram } from '../alarm/types';
import { estimateFrom, nativeSafetyNetAt } from '../planning/safetyNet';
import type { TripPlan } from '../planning/types';
import type { DurationMs, EpochMs } from '../shared/time';
import { evaluateFix, IMPRECISE_FIX_ACCURACY_METERS } from '../trigger/evaluateFix';
import type { LocationFix } from '../trigger/types';
import { toTripStatus } from './status';
import type {
  AlarmTrigger,
  TripCommand,
  TripEvent,
  TripProgress,
  TripState,
  Transition,
} from './types';

/** Si le lecteur JS n'a pas pu jouer l'alarme, le filet natif sonne ce délai plus tard. */
export const ALARM_FAILED_SAFETY_NET_DELAY_MS: DurationMs = 5_000;

type Riding = Extract<TripState, { phase: 'riding' }>;
type Alarming = Extract<TripState, { phase: 'alarming' }>;

const ignore = (state: TripState): Transition => ({ state, commands: [] });

const INITIAL_PROGRESS: TripProgress = { reachedIndex: 0, lastFix: null };

/** Déclencheurs pour lesquels c'est le lecteur JS qui joue l'alarme. */
const PLAYED_BY_JS: readonly AlarmTrigger[] = ['zone', 'progress', 'safetyNet'];

const scheduleSafetyNet = (program: AlarmProgram, at: EpochMs): TripCommand => ({
  type: 'SCHEDULE_SAFETY_NET',
  at,
  title: program.title,
  body: program.body,
});

const canStart = (state: TripState): boolean =>
  state.phase === 'idle' || state.phase === 'awake' || state.phase === 'cancelled';

/**
 * Passage en alarme.
 * - JS joue l'alarme : le filet natif reste programmé tant que le lecteur n'a pas confirmé
 *   (ALARM_STARTED), pour couvrir un échec de lecture ;
 * - géorepérage natif : le natif joue le programme, on annule le filet natif ;
 * - filet natif : ce qui sonne EST le filet (alerte AlarmKit sur iOS), on ne l'annule pas.
 */
function startAlarm(
  state: Riding,
  trigger: AlarmTrigger,
  now: EpochMs,
  progress: TripProgress,
): Transition {
  const next: Alarming = {
    phase: 'alarming',
    plan: state.plan,
    program: state.program,
    progress,
    startedAt: state.startedAt,
    alarmStartedAt: now,
    trigger,
    headphonesLost: false,
  };
  const update: TripCommand = {
    type: 'UPDATE_STATUS',
    status: toTripStatus(state.plan, progress.reachedIndex, 'alarming'),
  };
  const commands: TripCommand[] =
    trigger === 'nativeSafetyNet'
      ? [update]
      : trigger === 'nativeGeofence'
        ? [{ type: 'CANCEL_SAFETY_NET' }, update]
        : [{ type: 'PLAY_ALARM', program: state.program }, update];
  return { state: next, commands };
}

function onLocation(state: Riding, fix: LocationFix, receivedAt: EpochMs): Transition {
  const evaluation = evaluateFix(state.plan, state.progress, fix, receivedAt);
  if (!evaluation.accepted) return ignore(state);
  const { progress, trigger } = evaluation;
  if (trigger !== null) return startAlarm(state, trigger, receivedAt, progress);

  if (progress.reachedIndex === state.progress.reachedIndex) {
    return { state: { ...state, progress }, commands: [] };
  }
  const update: TripCommand = {
    type: 'UPDATE_STATUS',
    status: toTripStatus(state.plan, progress.reachedIndex, 'riding'),
  };
  // Le filet n'est recalculé que sur une position précise, depuis la position fractionnaire.
  if (fix.accuracyMeters > IMPRECISE_FIX_ACCURACY_METERS) {
    return { state: { ...state, progress }, commands: [update] };
  }
  const estimate = estimateFrom(state.plan, progress.position ?? progress.reachedIndex, receivedAt);
  return {
    state: { ...state, progress, safetyNetAt: estimate.safetyNetAt },
    commands: [
      scheduleSafetyNet(state.program, nativeSafetyNetAt(estimate.safetyNetAt, estimate.arrivalAt)),
      update,
    ],
  };
}

function restore(
  plan: TripPlan,
  program: AlarmProgram,
  alarming: boolean,
  now: EpochMs,
): Transition {
  const base = { plan, program, progress: INITIAL_PROGRESS, startedAt: plan.plannedAt };
  const tracking: TripCommand = { type: 'START_TRACKING', plan, program };
  if (!alarming) {
    return {
      state: { phase: 'riding', ...base, safetyNetAt: plan.safetyNetAt, restored: true },
      commands: [tracking, { type: 'SHOW_STATUS', status: toTripStatus(plan, 0, 'riding') }],
    };
  }
  // Le natif ne dit pas ce qui a sonné : passé l'échéance du filet natif, c'est lui.
  const trigger: AlarmTrigger =
    now >= nativeSafetyNetAt(plan.safetyNetAt, plan.estimatedArrivalAt)
      ? 'nativeSafetyNet'
      : 'nativeGeofence';
  return {
    state: { phase: 'alarming', ...base, alarmStartedAt: now, trigger, headphonesLost: false },
    commands: [tracking, { type: 'SHOW_STATUS', status: toTripStatus(plan, 0, 'alarming') }],
  };
}

const STOP_EVERYTHING: readonly TripCommand[] = [
  { type: 'CANCEL_SAFETY_NET' },
  { type: 'STOP_TRACKING' },
  { type: 'END_STATUS' },
];

const playedByJs = (state: TripState): state is Alarming =>
  state.phase === 'alarming' && PLAYED_BY_JS.includes(state.trigger);

/**
 * Machine à états du trajet : état + événement → nouvel état + commandes déclaratives.
 * Tout événement inattendu dans l'état courant est ignoré (même état, aucune commande).
 */
export function reduceTrip(state: TripState, event: TripEvent): Transition {
  switch (event.type) {
    case 'START': {
      if (!canStart(state)) return ignore(state);
      const { plan, program, now } = event;
      return {
        state: {
          phase: 'riding',
          plan,
          program,
          progress: INITIAL_PROGRESS,
          startedAt: now,
          safetyNetAt: plan.safetyNetAt,
        },
        commands: [
          { type: 'START_TRACKING', plan, program },
          scheduleSafetyNet(program, nativeSafetyNetAt(plan.safetyNetAt, plan.estimatedArrivalAt)),
          { type: 'SHOW_STATUS', status: toTripStatus(plan, 0, 'riding') },
        ],
      };
    }
    case 'RESTORE':
      return canStart(state)
        ? restore(event.plan, event.program, event.alarming, event.now)
        : ignore(state);
    case 'LOCATION':
      return state.phase === 'riding'
        ? onLocation(state, event.fix, event.receivedAt ?? event.fix.timestamp)
        : ignore(state);
    case 'TICK':
      return state.phase === 'riding' && event.now >= state.safetyNetAt
        ? startAlarm(state, 'safetyNet', event.now, state.progress)
        : ignore(state);
    case 'NATIVE_ALARM':
      return state.phase === 'riding'
        ? startAlarm(
            state,
            event.source === 'geofence' ? 'nativeGeofence' : 'nativeSafetyNet',
            event.now,
            state.progress,
          )
        : ignore(state);
    case 'ALARM_STARTED':
      if (!playedByJs(state)) return ignore(state);
      return {
        state: state.playbackFailed === true ? { ...state, playbackFailed: false } : state,
        commands: [{ type: 'CANCEL_SAFETY_NET' }],
      };
    case 'ALARM_FAILED':
      return playedByJs(state) && state.playbackFailed !== true
        ? {
            state: { ...state, playbackFailed: true },
            commands: [
              scheduleSafetyNet(state.program, event.now + ALARM_FAILED_SAFETY_NET_DELAY_MS),
            ],
          }
        : ignore(state);
    case 'TRACKING_FAILED':
      if (state.phase !== 'riding') return ignore(state);
      // Trajet repris : le filet natif est la seule protection qui reste. Ni CANCEL_SAFETY_NET
      // ni STOP_TRACKING (l'arrêt natif du trajet annule aussi le filet).
      return {
        state: { phase: 'idle' },
        commands: state.restored === true ? [{ type: 'END_STATUS' }] : STOP_EVERYTHING,
      };
    case 'HEADPHONES_LOST':
      return state.phase === 'alarming' && !state.headphonesLost
        ? { state: { ...state, headphonesLost: true }, commands: [] }
        : ignore(state);
    case 'ACKNOWLEDGE':
      return state.phase === 'alarming'
        ? {
            state: {
              phase: 'awake',
              plan: state.plan,
              trigger: state.trigger,
              acknowledgedAt: event.now,
            },
            commands: [{ type: 'STOP_ALARM' }, ...STOP_EVERYTHING],
          }
        : ignore(state);
    case 'CANCEL':
      if (state.phase !== 'riding' && state.phase !== 'alarming') return ignore(state);
      return {
        state: { phase: 'cancelled', plan: state.plan, cancelledAt: event.now },
        commands:
          state.phase === 'alarming'
            ? [{ type: 'STOP_ALARM' }, ...STOP_EVERYTHING]
            : STOP_EVERYTHING,
      };
    case 'RESET':
      // L'arrêt du lecteur est idempotent : aucune alarme ne survit au retour à l'accueil.
      return state.phase === 'awake' || state.phase === 'cancelled'
        ? { state: { phase: 'idle' }, commands: [{ type: 'STOP_ALARM' }] }
        : ignore(state);
  }
}
