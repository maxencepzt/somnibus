import { InMemoryKeyValueStore } from '@/adapters/fake';

import { PreferencesRepository } from './PreferencesRepository';

describe('PreferencesRepository', () => {
  it('remembers that onboarding is done', () => {
    const store = new InMemoryKeyValueStore();
    const preferences = new PreferencesRepository(store);
    expect(preferences.isOnboardingDone()).toBe(false);
    preferences.setOnboardingDone();
    expect(new PreferencesRepository(store).isOnboardingDone()).toBe(true);
  });
});
