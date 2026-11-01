import { useEffect, useState } from 'react';

import type { SafetyNetState, TripIssue } from '@/application';
import { statusOfState, type TripState } from '@/domain';
import { useSafetyNet, useServices, useTripIssues, useTripState } from '@/state';

import type { TimelineStop } from '../components/StopTimeline';
import type { AlarmScreenProps } from '../screens/AlarmScreen';
import type { TripInProgressScreenProps, TripIssueView } from '../screens/TripInProgressScreen';
import { formatClock, safetyNetLabel, safetyNetSentence, signalView, toPickerLine } from './format';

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

/**
 * Incident du trajet en texte clair : ce qui ne marche plus, puis ce qui reste actif, d'après
 * l'état réel du filet (jamais « reste programmée » si ce n'est pas le cas).
 */
export function tripIssueView(issue: TripIssue, net: SafetyNetState): TripIssueView {
  const id = `${issue.kind}-${issue.at}`;
  const remains = safetyNetSentence(net);
  switch (issue.kind) {
    case 'trackingLost':
      return { id, title: 'Localisation perdue', message: remains };
    case 'safetyNetNotScheduled':
      return {
        id,
        title: 'Alarme de secours non programmée',
        message:
          'Seul le suivi de ta position pourra te réveiller : garde l’app ouverte si possible.',
      };
    case 'alarmPlaybackFailed':
      return { id, title: "L'alarme n'a pas pu jouer", message: remains };
    case 'restoreFailed':
      return { id, title: 'Trajet interrompu', message: remains };
    case 'commandFailed':
      if (issue.command === 'SHOW_STATUS' || issue.command === 'UPDATE_STATUS') {
        return {
          id,
          title: "Suivi sur l'écran verrouillé indisponible",
          message: 'Le réveil reste actif.',
        };
      }
      return {
        id,
        title: 'Incident technique',
        message: `${remains} Détail dans le journal des trajets.`,
      };
    default:
      return { id, title: 'Incident pendant le trajet', message: remains };
  }
}

/** Avertissement de l'écran d'alarme quand le son n'a pas pu démarrer. */
export function playbackFailedNotice(net: SafetyNetState): string {
  switch (net.status) {
    case 'scheduled':
      return net.nativeAt !== null
        ? `L'alarme n'a pas pu jouer : l'alarme de secours sonnera à ${formatClock(net.nativeAt)}.`
        : "L'alarme n'a pas pu jouer : l'alarme de secours va sonner.";
    case 'notScheduled':
      return "L'alarme n'a pas pu jouer et aucune alarme de secours n'est programmée.";
    case 'unknown':
      return "L'alarme n'a pas pu jouer : l'alarme de secours devrait sonner, sans certitude.";
  }
}

/** Heure courante, relue régulièrement (signal périmé). */
function useNow(intervalMs: number): number {
  const { clock } = useServices();
  const [now, setNow] = useState(() => clock.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(clock.now()), intervalMs);
    return () => clearInterval(timer);
  }, [clock, intervalMs]);
  return now;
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
export function useTripInProgressViewModel(
  options: { startNotice?: string | null | undefined } = {},
): TripInProgressViewModel {
  const { trip, tracking } = useServices();
  const state = useTripState();
  const issues = useTripIssues();
  const net = useSafetyNet();
  const now = useNow(15_000);
  const { clock } = useServices();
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
      safetyNetLabel: safetyNetLabel(net),
      signal: signalView(active.progress.lastFix, Math.max(now, clock.now())),
      undoVisible: undoVisible && active.phase === 'riding',
      onUndo: () => void trip.cancel(),
      simulated: tracking.activeSource === 'simulated',
      issues: issues.map((issue) => tripIssueView(issue, net)),
      startNotice: options.startNotice ?? null,
      onStop: () => void trip.cancel(),
    },
  };
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export type AlarmViewModel =
  | { readonly status: 'inactive' }
  /** Réveil acquitté ou trajet annulé : fond d'alarme seul, le temps de la redirection. */
  | { readonly status: 'ending' }
  | { readonly status: 'alarming'; readonly props: AlarmScreenProps };

/** Écran d'alarme branché : textes du programme, « Je suis réveillé » acquitte. */
export function useAlarmViewModel(): AlarmViewModel {
  const { trip } = useServices();
  const state = useTripState();
  const net = useSafetyNet();
  if (state.phase === 'awake' || state.phase === 'cancelled') return { status: 'ending' };
  if (state.phase !== 'alarming') return { status: 'inactive' };
  const { plan, program } = state;
  const destination = plan.stops[plan.stops.length - 1]?.name ?? '';
  return {
    status: 'alarming',
    props: {
      title: 'Descends à',
      stationName: destination,
      detail: lowerFirst(program.body),
      notice: state.playbackFailed === true ? playbackFailedNotice(net) : null,
      onAcknowledge: () => void trip.acknowledge(),
    },
  };
}
