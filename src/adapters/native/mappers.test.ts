import {
  fromNativeActiveTrip,
  fromNativeAlarmEvent,
  fromNativeFix,
  toNativeProgram,
  toNativeSession,
} from './mappers';
import { samplePlan, sampleProgram, sampleStatus } from './testing';

describe('native mappers', () => {
  it('flattens an alarm program for the native player', () => {
    const native = toNativeProgram(sampleProgram);
    expect(native.steps[0]).toEqual({
      afterMs: 0,
      sound: { soundId: 'gentleChime', volume: 0.6, route: 'headphones' },
      vibration: { segments: [{ durationMs: 200, amplitude: 0.5 }], repeat: true, intensity: 0.8 },
    });
    expect(native.steps[1]).toEqual({ afterMs: 30_000, sound: null, vibration: null });
    expect(native.onHeadphonesLost.intensity).toBe(1);
    expect(native.title).toBe('Descends à La Défense');
  });

  it('builds a native session whose geofence is the wake zone', () => {
    const session = toNativeSession({
      sessionId: 's1',
      plan: samplePlan,
      program: sampleProgram,
      status: sampleStatus,
    });
    expect(session.geofence).toEqual({ latitude: 48.888, longitude: 2.25, radiusMeters: 400 });
    expect(session.status).toEqual(sampleStatus);
  });

  it('restores exactly what was persisted', () => {
    const session = toNativeSession({
      sessionId: 's1',
      plan: samplePlan,
      program: sampleProgram,
      status: sampleStatus,
    });
    expect(
      fromNativeActiveTrip({ sessionId: 's1', payload: session.payload, alarming: true }),
    ).toEqual({ sessionId: 's1', plan: samplePlan, program: sampleProgram, alarming: true });
  });

  it.each([
    ['not json', '{oops'],
    ['wrong version', JSON.stringify({ v: 2, plan: samplePlan, program: sampleProgram })],
    ['missing program', JSON.stringify({ v: 1, plan: samplePlan })],
    ['null', 'null'],
  ])('returns null for an unreadable payload (%s)', (_label, payload) => {
    expect(fromNativeActiveTrip({ sessionId: 's1', payload, alarming: false })).toBeNull();
  });

  it('converts native fixes and alarm events', () => {
    expect(
      fromNativeFix({
        latitude: 1,
        longitude: 2,
        accuracyMeters: 300,
        timestamp: 5,
        source: 'network',
      }),
    ).toEqual({
      position: { lat: 1, lon: 2 },
      accuracyMeters: 300,
      timestamp: 5,
      source: 'network',
    });
    expect(fromNativeAlarmEvent({ type: 'stepReached', stepIndex: 1, at: 9 })).toEqual({
      type: 'stepReached',
      stepIndex: 1,
      at: 9,
    });
    expect(fromNativeAlarmEvent({ type: 'headphonesLost', at: 3 })).toEqual({
      type: 'headphonesLost',
      at: 3,
    });
  });
});
