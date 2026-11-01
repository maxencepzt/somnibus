import { InMemoryKeyValueStore } from '@/adapters/fake';
import { FakeCurrentPositionProvider } from '@/adapters/location';
import { createFakeNative } from '@/adapters/native/testing';
import { BundledNetworkRepository } from '@/adapters/network';

import fixture from '../../fixtures/network.fixture.json';

import { createServices } from './createServices';

const baseConfig = () => ({
  store: new InMemoryKeyValueStore(),
  networkRepository: new BundledNetworkRepository(() => fixture as unknown),
  positions: new FakeCurrentPositionProvider(),
  clock: { now: () => 0 },
  newId: () => 'id',
});

describe('createServices', () => {
  it('wires fakes when the native module is missing', async () => {
    const services = await createServices({ ...baseConfig(), native: null });
    expect(services.native).toBeNull();
    expect(services.trip.getState()).toEqual({ phase: 'idle' });
    expect(services.settings.loadAlarmSettings().escalationDelaySeconds).toBe(30);
    expect(services.network.lines.length).toBeGreaterThan(0);
    services.trip.dispose();
  });

  it('wires the native module when present', async () => {
    const fake = createFakeNative();
    const services = await createServices({ ...baseConfig(), native: fake.native });
    await services.deviceInfo.get();
    expect(fake.api.getDeviceInfo).toHaveBeenCalled();
    expect(fake.listenerCount('onLocation')).toBe(1);
    services.trip.dispose();
  });
});
