import { renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { InMemoryKeyValueStore } from '@/adapters/fake';

import { PreferencesProvider, PreferencesRepository, usePreferences } from './preferences';

describe('PreferencesRepository', () => {
  it('remembers that onboarding is done', () => {
    const store = new InMemoryKeyValueStore();
    const preferences = new PreferencesRepository(store);
    expect(preferences.isOnboardingDone()).toBe(false);
    preferences.setOnboardingDone();
    expect(new PreferencesRepository(store).isOnboardingDone()).toBe(true);
  });

  it('is provided through context', async () => {
    const preferences = new PreferencesRepository(new InMemoryKeyValueStore());
    const { result } = await renderHook(() => usePreferences(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <PreferencesProvider preferences={preferences}>{children}</PreferencesProvider>
      ),
    });
    expect(result.current).toBe(preferences);
  });
});
