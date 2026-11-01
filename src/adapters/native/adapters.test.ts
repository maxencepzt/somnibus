import { createNativeAdapters } from './index';
import { toNativeSession } from './mappers';
import { createFakeNative, samplePlan, sampleProgram, sampleStatus } from './testing';

describe('native adapters', () => {
  it('starts and restores a trip through the native module', async () => {
    const fake = createFakeNative();
    const { tracker } = createNativeAdapters(fake.native);
    const session = {
      sessionId: 's1',
      plan: samplePlan,
      program: sampleProgram,
      status: sampleStatus,
    };

    await tracker.start(session);
    expect(fake.api.startTrip).toHaveBeenCalledWith(toNativeSession(session));

    fake.api.getActiveTrip.mockResolvedValueOnce({
      sessionId: 's1',
      payload: toNativeSession(session).payload,
      alarming: false,
    });
    await expect(tracker.restore()).resolves.toMatchObject({ sessionId: 's1', alarming: false });
  });

  it('cleans up an unreadable native trip on restore', async () => {
    const fake = createFakeNative();
    fake.api.getActiveTrip.mockResolvedValueOnce({ sessionId: 's1', payload: '{', alarming: true });
    await expect(createNativeAdapters(fake.native).tracker.restore()).resolves.toBeNull();
    expect(fake.api.stopTrip).toHaveBeenCalled();
  });

  it('forwards native events and unsubscribes', () => {
    const fake = createFakeNative();
    const { tracker, alarmPlayer, audioRoutes } = createNativeAdapters(fake.native);
    const fixes: unknown[] = [];
    const alarms: unknown[] = [];
    const routes: unknown[] = [];
    const unsubscribe = tracker.onFix((fix) => fixes.push(fix));
    alarmPlayer.onEvent((event) => alarms.push(event));
    audioRoutes.onChange((route) => routes.push(route));

    fake.emit('onLocation', {
      latitude: 1,
      longitude: 2,
      accuracyMeters: 50,
      timestamp: 1,
      source: 'gps',
    });
    fake.emit('onAlarmEvent', { type: 'headphonesLost', at: 2 });
    fake.emit('onAudioRouteChange', { headphones: false, kind: 'none' });
    unsubscribe();
    fake.emit('onLocation', {
      latitude: 3,
      longitude: 4,
      accuracyMeters: 50,
      timestamp: 2,
      source: 'gps',
    });

    expect(fixes).toEqual([
      { position: { lat: 1, lon: 2 }, accuracyMeters: 50, timestamp: 1, source: 'gps' },
    ]);
    expect(alarms).toEqual([{ type: 'headphonesLost', at: 2 }]);
    expect(routes).toEqual([{ headphones: false, kind: 'none' }]);
    expect(fake.listenerCount('onLocation')).toBe(0);
  });

  it('maps previews, safety net, status and device info', async () => {
    const fake = createFakeNative();
    const adapters = createNativeAdapters(fake.native);

    await adapters.alarmPlayer.preview({
      vibration: { pattern: sampleProgram.onHeadphonesLost.pattern, intensity: 0.5 },
      durationMs: 3000,
    });
    expect(fake.api.preview).toHaveBeenCalledWith(
      { segments: [{ durationMs: 800, amplitude: 1 }], repeat: true, intensity: 0.5 },
      null,
      3000,
    );

    await adapters.safetyNet.schedule(1000, 'Descends', 'Dans 1 arrêt');
    expect(fake.api.scheduleSafetyNet).toHaveBeenCalledWith(1000, 'Descends', 'Dans 1 arrêt');

    await adapters.statusPresenter.update(sampleStatus);
    expect(fake.api.updateTripStatus).toHaveBeenCalledWith(sampleStatus);

    await expect(adapters.deviceInfo.get()).resolves.toEqual({
      platform: 'android',
      osVersion: '12',
      manufacturer: 'oneplus',
    });
    await expect(adapters.permissions.request('locationAlways')).resolves.toBe('denied');
  });
});
