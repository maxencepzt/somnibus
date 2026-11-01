import type { AlarmProgram } from '../alarm/types';
import { recomputeSafetyNetAt } from '../planning/safetyNet';
import type { TripPlan } from '../planning/types';
import type { DurationMs, EpochMs } from '../shared/time';
import { evaluateFix } from '../trigger/evaluateFix';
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

/**
 * Le filet natif (AlarmKit / AlarmManager) est programmé ce délai après l'échéance JS :
 * quand JS est vivant, son filet sonne en premier et annule le natif.
 */
export const NATIVE_SAFETY_NET_DELAY_MS: DurationMs = 60_000;

type Riding = Extract<TripState, { phase: 'riding' }>;
type Alarming = Extract<TripState, { phase: 'alarming' }>;

const ignore = (state: TripState): Transition => ({ state, commands: [] });

const INITIAL_PROGRESS: TripProgress = { reachedIndex: 0, lastFix: null };

const scheduleSafetyNet = (program: AlarmProgram, safetyNetAt: EpochMs): TripCommand => ({
  type: 'SCHEDULE_SAFETY_NET',
  at: safetyNetAt + NATIVE_SAFETY_NET_DELAY_MS,
  title: program.title,
  body: program.body,
});

const canStart = (state: TripState): boolean =>
  state.phase === 'idle' || state.phase === 'awake' || state.phase === 'cancelled';

function startAlarm(
  state: Riding,
  trigger: AlarmTrigger,
  now: EpochMs,
  progress: TripProgress,
  playsInJs: boolean,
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
  const commands: TripCommand[] = [
    ...(playsInJs ? [{ type: 'PLAY_ALARM', program: state.program } as const] : []),
    { type: 'CANCEL_SAFETY_NET' },
    { type: 'UPDATE_STATUS', status: toTripStatus(state.plan, progress.reachedIndex, 'alarming') },
  ];
  return { state: next, commands };
}

function onLocation(state: Riding, fix: LocationFix): Transition {
  const evaluation = evaluateFix(state.plan, state.progress, fix);
  if (!evaluation.accepted) return ignore(state);
  const { progress, trigger } = evaluation;
  if (trigger !== null) return startAlarm(state, trigger, fix.timestamp, progress, true);

  if (progress.reachedIndex === state.progress.reachedIndex) {
    return { state: { ...state, progress }, commands: [] };
  }
  const safetyNetAt = recomputeSafetyNetAt(state.plan, progress.reachedIndex, fix.timestamp);
  return {
    state: { ...state, progress, safetyNetAt },
    commands: [
      scheduleSafetyNet(state.program, safetyNetAt),
      { type: 'UPDATE_STATUS', status: toTripStatus(state.plan, progress.reachedIndex, 'riding') },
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
      state: { phase: 'riding', ...base, safetyNetAt: plan.safetyNetAt },
      commands: [tracking, { type: 'SHOW_STATUS', status: toTripStatus(plan, 0, 'riding') }],
    };
  }
  // Le natif ne dit pas ce qui a sonné : passé l'échéance du filet natif, c'est lui.
  const trigger: AlarmTrigger =
    now >= plan.safetyNetAt + NATIVE_SAFETY_NET_DELAY_MS ? 'nativeSafetyNet' : 'nativeGeofence';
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
          scheduleSafetyNet(program, plan.safetyNetAt),
          { type: 'SHOW_STATUS', status: toTripStatus(plan, 0, 'riding') },
        ],
      };
    }
    case 'RESTORE':
      return canStart(state)
        ? restore(event.plan, event.program, event.alarming, event.now)
        : ignore(state);
    case 'LOCATION':
      return state.phase === 'riding' ? onLocation(state, event.fix) : ignore(state);
    case 'TICK':
      return state.phase === 'riding' && event.now >= state.safetyNetAt
        ? startAlarm(state, 'safetyNet', event.now, state.progress, true)
        : ignore(state);
    case 'NATIVE_ALARM':
      return state.phase === 'riding'
        ? startAlarm(
            state,
            event.source === 'geofence' ? 'nativeGeofence' : 'nativeSafetyNet',
            event.now,
            state.progress,
            false,
          )
        : ignore(state);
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
      return state.phase === 'awake' || state.phase === 'cancelled'
        ? { state: { phase: 'idle' }, commands: [] }
        : ignore(state);
  }
}
