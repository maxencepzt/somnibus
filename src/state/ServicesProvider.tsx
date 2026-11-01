import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import type { Services } from '@/bootstrap';

type ServicesState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly services: Services }
  | { readonly status: 'error'; readonly error: Error };

const ServicesContext = createContext<Services | null>(null);

export interface ServicesProviderProps {
  readonly create: () => Promise<Services>;
  readonly children: ReactNode;
  /** Affiché pendant le chargement du réseau. */
  readonly fallback: ReactNode;
  readonly renderError: (error: Error) => ReactNode;
}

/** Construit les services une fois, reprend un trajet actif côté natif, puis rend l'app. */
export function ServicesProvider({
  create,
  children,
  fallback,
  renderError,
}: ServicesProviderProps) {
  const [state, setState] = useState<ServicesState>({ status: 'loading' });

  useEffect(() => {
    let disposed = false;
    let created: Services | null = null;
    create()
      .then(async (services) => {
        created = services;
        await services.trip.restore();
        if (!disposed) setState({ status: 'ready', services });
      })
      .catch((error: unknown) => {
        if (!disposed) {
          setState({
            status: 'error',
            error: error instanceof Error ? error : new Error(String(error)),
          });
        }
      });
    return () => {
      disposed = true;
      created?.trip.dispose();
    };
  }, [create]);

  if (state.status === 'loading') return <>{fallback}</>;
  if (state.status === 'error') return <>{renderError(state.error)}</>;
  return <ServicesContext.Provider value={state.services}>{children}</ServicesContext.Provider>;
}

export function useServices(): Services {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('useServices doit être utilisé sous <ServicesProvider>');
  return services;
}

/** Pour les tests et les aperçus : fournit des services déjà construits. */
export function StaticServicesProvider({
  services,
  children,
}: {
  services: Services;
  children: ReactNode;
}) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}
