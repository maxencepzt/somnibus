import { useEffect, useRef } from 'react';

import type { TripState } from '@/domain';
import { useServices, useTripState } from '@/state';

export interface TripNavigation {
  /** Écran du trajet en cours, avec l'accueil dessous. */
  showTrip(): void;
  /** Écran d'alarme plein écran. */
  showAlarm(): void;
  /** Retour à l'accueil. */
  showHome(): void;
}

/**
 * Observateur global : fait suivre la navigation à l'état du trajet.
 * - entrée en `riding` (départ ou restauration au démarrage) : écran du trajet ;
 * - entrée en `alarming` : écran d'alarme, une seule fois par alarme ;
 * - `awake` ou `cancelled` (acquitté ici ou depuis l'UI système, annulé) : remise à zéro, accueil.
 * `ready` : à false tant que la navigation n'est pas montée.
 */
export function useTripNavigation(navigation: TripNavigation, ready: boolean): void {
  const { trip } = useServices();
  const state = useTripState();
  const previous = useRef<TripState['phase'] | null>(null);
  const alarmShownFor = useRef<number | null>(null);
  const nav = useRef(navigation);

  useEffect(() => {
    nav.current = navigation;
  }, [navigation]);

  useEffect(() => {
    if (!ready) return;
    const before = previous.current;
    previous.current = state.phase;

    switch (state.phase) {
      case 'riding':
        if (before !== 'riding') nav.current.showTrip();
        return;
      case 'alarming':
        if (alarmShownFor.current !== state.alarmStartedAt) {
          alarmShownFor.current = state.alarmStartedAt;
          nav.current.showAlarm();
        }
        return;
      case 'awake':
      case 'cancelled':
        trip.reset();
        return;
      case 'idle':
        alarmShownFor.current = null;
        if (before !== null && before !== 'idle') nav.current.showHome();
    }
  }, [state, ready, trip]);
}
