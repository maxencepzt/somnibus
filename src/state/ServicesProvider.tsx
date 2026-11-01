import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import type { Services } from '@/bootstrap';

import type { PreferencesRepository } from './PreferencesRepository';

type ServicesState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly services: Services }
  | { readonly status: 'error'; readonly error: Error };

/** Résultat de la reprise d'un trajet actif côté natif, lancée en arrière-plan au démarrage. */
export type RestoreStatus =
  | { readonly status: 'pending' }
  /** `restored` : un trajet a été repris (l'app doit l'afficher). */
  | { readonly status: 'done'; readonly restored: boolean }
  | { readonly status: 'failed'; readonly error: Error };

const ServicesContext = createContext<Services | null>(null);
const RestoreContext = createContext<RestoreStatus>({ status: 'done', restored: false });

export interface ServicesProviderProps {
  readonly create: () => Promise<Services>;
  readonly children: ReactNode;
  /** Affiché pendant la construction des services (chargement du réseau). */
  readonly fallback: ReactNode;
  readonly renderError: (error: Error) => ReactNode;
  /** Échec de la reprise d'un trajet : signalé, jamais fatal. */
  readonly onRestoreError?: ((error: Error) => void) | undefined;
}

const asError = (error: unknown) => (error instanceof Error ? error : new Error(String(error)));

/**
 * Construit les services une fois et rend l'app dès qu'ils existent. La reprise d'un trajet actif
 * côté natif tourne ensuite en arrière-plan ; son résultat est lisible par `useRestoreStatus`.
 */
export function ServicesProvider({
  create,
  children,
  fallback,
  renderError,
  onRestoreError,
}: ServicesProviderProps) {
  const [state, setState] = useState<ServicesState>({ status: 'loading' });
  const [restore, setRestore] = useState<RestoreStatus>({ status: 'pending' });
  const onRestoreErrorRef = useRef(onRestoreError);

  useEffect(() => {
    onRestoreErrorRef.current = onRestoreError;
  }, [onRestoreError]);

  useEffect(() => {
    let disposed = false;
    let created: Services | null = null;
    create()
      .then((services) => {
        if (disposed) {
          // Démonté avant la fin : ne rien reprendre.
          services.trip.dispose();
          return;
        }
        created = services;
        setState({ status: 'ready', services });
        services.trip
          .restore()
          .then((restored) => {
            if (!disposed) setRestore({ status: 'done', restored });
          })
          .catch((error: unknown) => {
            const e = asError(error);
            onRestoreErrorRef.current?.(e);
            if (!disposed) setRestore({ status: 'failed', error: e });
          });
      })
      .catch((error: unknown) => {
        if (!disposed) setState({ status: 'error', error: asError(error) });
      });
    return () => {
      disposed = true;
      created?.trip.dispose();
    };
  }, [create]);

  if (state.status === 'loading') return <>{fallback}</>;
  if (state.status === 'error') return <>{renderError(state.error)}</>;
  return (
    <ServicesContext.Provider value={state.services}>
      <RestoreContext.Provider value={restore}>{children}</RestoreContext.Provider>
    </ServicesContext.Provider>
  );
}

export function useServices(): Services {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('useServices doit être utilisé sous <ServicesProvider>');
  return services;
}

/** Préférences de l'interface. */
export function usePreferences(): PreferencesRepository {
  return useServices().preferences;
}

/** État de la reprise d'un trajet au démarrage. */
export function useRestoreStatus(): RestoreStatus {
  return useContext(RestoreContext);
}

/** Pour les tests et les aperçus : fournit des services déjà construits. */
export function StaticServicesProvider({
  services,
  restore = { status: 'done', restored: false },
  children,
}: {
  services: Services;
  restore?: RestoreStatus;
  children: ReactNode;
}) {
  return (
    <ServicesContext.Provider value={services}>
      <RestoreContext.Provider value={restore}>{children}</RestoreContext.Provider>
    </ServicesContext.Provider>
  );
}
