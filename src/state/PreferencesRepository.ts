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
