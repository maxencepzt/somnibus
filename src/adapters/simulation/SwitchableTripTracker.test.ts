import { FakeTripTracker } from '../fake';
import { samplePlan, sampleProgram, sampleStatus } from '../native/testing';

import { SwitchableTripTracker } from './SwitchableTripTracker';

const session = { sessionId: 's', plan: samplePlan, program: sampleProgram, status: sampleStatus };
const fix = (lat: number) => ({
  position: { lat, lon: 2 },
  accuracyMeters: 10,
  timestamp: 1,
  source: 'gps' as const,
});

describe('SwitchableTripTracker', () => {
  it('routes the trip to the selected tracker and only forwards its fixes', async () => {
    const device = new FakeTripTracker();
    const simulated = new FakeTripTracker();
    const tracker = new SwitchableTripTracker(device, simulated);
    const received: number[] = [];
    tracker.onFix((f) => received.push(f.position.lat));

    tracker.use('simulated');
    await tracker.start(session);
    expect(simulated.session).not.toBeNull();
    expect(device.session).toBeNull();
    tracker.use('device');
    expect(tracker.activeSource).toBe('simulated');
    expect(tracker.currentSource).toBe('device');

    device.fixes.emit(fix(1));
    simulated.fixes.emit(fix(2));
    expect(received).toEqual([2]);

    await tracker.stop();
    expect(simulated.session).toBeNull();
  });

  it('restores from the device tracker and forwards native alarms from both', async () => {
    const device = new FakeTripTracker();
    const tracker = new SwitchableTripTracker(device, new FakeTripTracker());
    device.restorable = {
      sessionId: 's',
      plan: samplePlan,
      program: sampleProgram,
      alarming: true,
    };
    const alarms: string[] = [];
    const unsubscribe = tracker.onNativeAlarm((e) => alarms.push(e.source));

    await expect(tracker.restore()).resolves.toMatchObject({ alarming: true });
    device.nativeAlarms.emit({ source: 'geofence', at: 1 });
    unsubscribe();
    device.nativeAlarms.emit({ source: 'safetyNet', at: 2 });
    expect(alarms).toEqual(['geofence']);
    expect(tracker.currentSource).toBe('device');
  });
});
