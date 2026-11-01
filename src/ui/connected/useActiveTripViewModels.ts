import { useEffect, useState } from 'react';

import { statusOfState, type TripState } from '@/domain';
import { useServices, useTripState } from '@/state';

import type { TimelineStop } from '../components/StopTimeline';
import type { AlarmScreenProps } from '../screens/AlarmScreen';
import type { TripInProgressScreenProps } from '../screens/TripInProgressScreen';
import { formatClock, signalOf, toPickerLine } from './format';

/** Durée du bandeau « Annuler » après le départ (parcours P1). */
export const UNDO_WINDOW_MS = 5_000;

type ActiveState = Extract<TripState, { phase: 'riding' | 'alarming' }>;

export function timelineOf(state: ActiveState): readonly TimelineStop[] {
  const { stops, wakeIndex } = state.plan;
  const reached = state.progress.reachedIndex;
  const last = stops.length - 1;
  return stops.map((stop, index) => {
    const role =
      index === 0
        ? 'origin'
        : index === wakeIndex
          ? 'wake'
          : index === last
            ? 'destination'
            : undefined;
    return {
      id: `${stop.id}-${index}`,
      name: stop.name,
      state: index < reached ? 'passed' : index === reached ? 'current' : 'upcoming',
      ...(role !== undefined ? { role } : {}),
    };
  });
}

/** Le bandeau « Annuler » reste visible pendant les 5 premières secondes du trajet. */
function useUndoVisible(startedAt: number | null): boolean {
  const { clock } = useServices();
  const [now, setNow] = useState(() => clock.now());
  const visible = startedAt !== null && now - startedAt < UNDO_WINDOW_MS;

  useEffect(() => {
    if (startedAt === null) return undefined;
    const remaining = startedAt + UNDO_WINDOW_MS - clock.now();
    if (remaining <= 0) return undefined;
    const timer = setTimeout(() => setNow(clock.now()), remaining);
    return () => clearTimeout(timer);
  }, [startedAt, clock]);

  return visible;
}

export type TripInProgressViewModel =
  | { readonly status: 'inactive' }
  | { readonly status: 'active'; readonly props: TripInProgressScreenProps };

/** Trajet en cours branché sur l'état du TripController. « Arrêter » annule le trajet. */
export function useTripInProgressViewModel(): TripInProgressViewModel {
  const { trip, tracking } = useServices();
  const state = useTripState();
  const active = state.phase === 'riding' || state.phase === 'alarming' ? state : null;
  const undoVisible = useUndoVisible(active?.startedAt ?? null);

  if (active === null) return { status: 'inactive' };
  const status = statusOfState(active);
  return {
    status: 'active',
    props: {
      line: toPickerLine(active.plan.line),
      headsign: active.plan.headsign,
      stopsBeforeWake: status?.stopsBeforeWake ?? 0,
      stops: timelineOf(active),
      safetyNetTime: active.phase === 'riding' ? formatClock(active.safetyNetAt) : null,
      signal: signalOf(active.progress.lastFix),
      undoVisible: undoVisible && active.phase === 'riding',
      onUndo: () => void trip.cancel(),
      simulated: tracking.currentSource === 'simulated',
      onStop: () => void trip.cancel(),
    },
  };
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export type AlarmViewModel =
  | { readonly status: 'inactive' }
  | { readonly status: 'alarming'; readonly props: AlarmScreenProps };

/** Écran d'alarme branché : textes du programme, « Je suis réveillé » acquitte. */
export function useAlarmViewModel(): AlarmViewModel {
  const { trip } = useServices();
  const state = useTripState();
  if (state.phase !== 'alarming') return { status: 'inactive' };
  const { plan, program } = state;
  const destination = plan.stops[plan.stops.length - 1]?.name ?? '';
  return {
    status: 'alarming',
    props: {
      title: 'Descends à',
      stationName: destination,
      detail: lowerFirst(program.body),
      onAcknowledge: () => void trip.acknowledge(),
    },
  };
}
