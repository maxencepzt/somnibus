import { useEffect, useRef } from 'react';

import type { TripState } from '@/domain';
import { useRestoreStatus, useServices, useTripState } from '@/state';

export interface TripNavigation {
  /** Écran du trajet en cours, avec l'accueil dessous. */
  showTrip(): void;
  /** Écran d'alarme plein écran. */
  showAlarm(): void;
  /** Retour à l'accueil. */
  showHome(): void;
}

/**
 * Observateur global de la navigation.
 * - trajet repris au démarrage (en `riding`) : écran du trajet. Un départ local navigue lui-même,
 *   après `started` seulement (un échec de démarrage reste sur le récapitulatif) ;
 * - entrée en `alarming` : écran d'alarme, une seule fois par alarme ;
 * - `awake` ou `cancelled` (acquitté ici ou depuis l'UI système, annulé) : remise à zéro, accueil.
 * `ready` : false tant que la navigation n'est pas montée.
 */
export function useTripNavigation(navigation: TripNavigation, ready: boolean): void {
  const { trip } = useServices();
  const state = useTripState();
  const restore = useRestoreStatus();
  const previous = useRef<TripState['phase'] | null>(null);
  const alarmShownFor = useRef<number | null>(null);
  const restoreHandled = useRef(false);
  const nav = useRef(navigation);

  useEffect(() => {
    nav.current = navigation;
  }, [navigation]);

  useEffect(() => {
    if (!ready || restoreHandled.current || restore.status === 'pending') return;
    restoreHandled.current = true;
    if (restore.status === 'done' && restore.restored && trip.getState().phase === 'riding') {
      nav.current.showTrip();
    }
  }, [ready, restore, trip]);

  useEffect(() => {
    if (!ready) return;
    const before = previous.current;
    previous.current = state.phase;

    switch (state.phase) {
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
        if (before === 'awake' || before === 'cancelled') nav.current.showHome();
        return;
      case 'riding':
        return;
    }
  }, [state, ready, trip]);
}
