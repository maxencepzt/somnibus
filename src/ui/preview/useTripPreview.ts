import { useEffect, useState } from 'react';

import type { TimelineStop } from '../components/StopTimeline';
import type { AlarmScreenProps } from '../screens/AlarmScreen';
import type { TripInProgressScreenProps } from '../screens/TripInProgressScreen';
import { METRO_1, METRO_1_STATIONS } from './sampleData';

const UNDO_MS = 5000;

/** Aperçu du trajet en cours : métro 1, Nation → La Défense, rame à Porte Maillot. */
export function useTripInProgressPreview(): Omit<TripInProgressScreenProps, 'onStop'> {
  const [undoVisible, setUndoVisible] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setUndoVisible(false), UNDO_MS);
    return () => clearTimeout(timer);
  }, []);

  const from = METRO_1_STATIONS.indexOf('Nation');
  const route = METRO_1_STATIONS.slice(from);
  const current = route.indexOf('Porte Maillot');
  const wake = route.length - 2;
  const stops: TimelineStop[] = route.map((name, index) => ({
    id: name,
    name,
    state: index < current ? 'passed' : index === current ? 'current' : 'upcoming',
    ...(index === 0 ? { role: 'origin' as const } : {}),
    ...(index === wake ? { role: 'wake' as const } : {}),
    ...(index === route.length - 1 ? { role: 'destination' as const } : {}),
  }));

  return {
    line: METRO_1,
    headsign: 'La Défense',
    stopsBeforeWake: wake - current,
    stops,
    safetyNetTime: '8 h 42',
    signal: { quality: 'approximate', label: 'approximatif (réseau)' },
    undoVisible,
    onUndo: () => setUndoVisible(false),
  };
}

/** Aperçu de l'écran d'alarme. */
export function useAlarmPreview(): Omit<AlarmScreenProps, 'onAcknowledge'> {
  return { title: 'Descends à', stationName: 'La Défense', detail: 'dans 1 arrêt' };
}
