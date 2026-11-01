import { createContext, useContext, type ReactNode } from 'react';

import type { KeyValueStore } from '@/domain';

const KEYS = {
  onboardingDone: 'ui.onboardingDone',
} as const;

/** Préférences propres à l'interface (hors réglages d'alarme), dans le KeyValueStore. */
export class PreferencesRepository {
  constructor(private readonly store: KeyValueStore) {}

  isOnboardingDone(): boolean {
    return this.store.get<boolean>(KEYS.onboardingDone) === true;
  }

  setOnboardingDone(done = true): void {
    this.store.set(KEYS.onboardingDone, done);
  }
}

const PreferencesContext = createContext<PreferencesRepository | null>(null);

export function PreferencesProvider({
  preferences,
  children,
}: {
  readonly preferences: PreferencesRepository;
  readonly children: ReactNode;
}) {
  return <PreferencesContext.Provider value={preferences}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesRepository {
  const preferences = useContext(PreferencesContext);
  if (!preferences) throw new Error('usePreferences doit être utilisé sous <PreferencesProvider>');
  return preferences;
}
