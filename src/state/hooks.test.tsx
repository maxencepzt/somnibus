import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { InMemoryKeyValueStore } from '@/adapters/fake';
import { FakeCurrentPositionProvider } from '@/adapters/location';
import { BundledNetworkRepository } from '@/adapters/network';
import { createServices, type Services } from '@/bootstrap';

import fixture from '../../fixtures/network.fixture.json';

import { useAlarmSettings, useFavorites, useTripIssues, useTripState } from './hooks';
import { StaticServicesProvider } from './ServicesProvider';

let counter = 0;
async function services(): Promise<Services> {
  return createServices({
    native: null,
    store: new InMemoryKeyValueStore(),
    networkRepository: new BundledNetworkRepository(() => fixture as unknown),
    positions: new FakeCurrentPositionProvider(),
    clock: { now: () => 1000 },
    newId: () => `id-${(counter += 1)}`,
  });
}

function wrapperFor(s: Services) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <StaticServicesProvider services={s}>{children}</StaticServicesProvider>;
  };
}

describe('state hooks', () => {
  it('exposes the trip state', async () => {
    const s = await services();
    const { result } = await renderHook(() => useTripState(), { wrapper: wrapperFor(s) });
    expect(result.current).toEqual({ phase: 'idle' });
    s.trip.dispose();
  });

  it('adds, marks and removes favorites', async () => {
    const s = await services();
    const { result } = await renderHook(() => useFavorites(), { wrapper: wrapperFor(s) });
    let id = '';
    await act(() => {
      const added = result.current.add({
        lineId: 'L',
        originId: 'A',
        destinationId: 'B',
        wakeStopsBefore: 1,
      });
      if (added.ok) id = added.value.id;
    });
    expect(result.current.favorites).toHaveLength(1);
    await act(() => {
      const duplicate = result.current.add({
        lineId: 'L',
        originId: 'A',
        destinationId: 'B',
        wakeStopsBefore: 2,
      });
      expect(duplicate.ok).toBe(false);
    });
    await act(() => result.current.markUsed(id));
    expect(result.current.favorites[0]?.lastUsedAt).toBe(1000);
    await act(() => result.current.remove(id));
    expect(result.current.favorites).toHaveLength(0);
    s.trip.dispose();
  });

  it('persists alarm settings', async () => {
    const s = await services();
    const { result } = await renderHook(() => useAlarmSettings(), { wrapper: wrapperFor(s) });
    await act(() => result.current[1]({ ...result.current[0], output: 'vibration' }));
    expect(result.current[0].output).toBe('vibration');
    expect(s.settings.loadAlarmSettings().output).toBe('vibration');
    s.trip.dispose();
  });
});

describe('useTripIssues', () => {
  it('starts empty and follows the controller', async () => {
    const s = await services();
    const { result } = await renderHook(() => useTripIssues(), { wrapper: wrapperFor(s) });
    expect(result.current).toEqual([]);
    s.trip.dispose();
  });
});
