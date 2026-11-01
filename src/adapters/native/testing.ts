import type { AlarmProgram } from '@/domain/alarm/types';
import type { TripPlan } from '@/domain/planning/types';
import type { TripStatus } from '@/domain/trip/types';

import type { SomnibusNativeApi } from './adapters';

export const samplePlan: TripPlan = {
  line: {
    id: 'IDFM:C01371',
    shortName: '1',
    longName: 'Métro 1',
    mode: 'metro',
    color: '#FFCD00',
    textColor: '#000000',
  },
  headsign: 'La Défense',
  stops: [
    { id: 'A', name: 'Nation', position: { lat: 48.848, lon: 2.396 }, secondsFromOrigin: 0 },
    {
      id: 'B',
      name: 'Esplanade de la Défense',
      position: { lat: 48.888, lon: 2.25 },
      secondsFromOrigin: 1500,
    },
    { id: 'C', name: 'La Défense', position: { lat: 48.892, lon: 2.238 }, secondsFromOrigin: 1620 },
  ],
  wakeIndex: 1,
  wakeStopsBefore: 1,
  zone: { center: { lat: 48.888, lon: 2.25 }, radiusMeters: 400 },
  plannedAt: 0,
  estimatedWakeAt: 1_500_000,
  estimatedArrivalAt: 1_620_000,
  safetyNetAt: 1_560_000,
};

export const sampleProgram: AlarmProgram = {
  steps: [
    {
      afterMs: 0,
      sound: { soundId: 'gentleChime', volume: 0.6, route: 'headphones' },
      vibration: {
        pattern: { id: 'crescendo', segments: [{ durationMs: 200, amplitude: 0.5 }], repeat: true },
        intensity: 0.8,
      },
    },
    { afterMs: 30_000, sound: null, vibration: null },
  ],
  onHeadphonesLost: {
    pattern: { id: 'longPulses', segments: [{ durationMs: 800, amplitude: 1 }], repeat: true },
    intensity: 1,
  },
  title: 'Descends à La Défense',
  body: 'Dans 1 arrêt',
};

export const sampleStatus: TripStatus = {
  lineShortName: '1',
  lineColor: '#FFCD00',
  lineTextColor: '#000000',
  wakeStationName: 'Esplanade de la Défense',
  destinationName: 'La Défense',
  stopsBeforeWake: 3,
  phase: 'riding',
};

type Listener = (payload: never) => void;

/** Faux module natif : chaque fonction est un jest.fn, les événements se déclenchent avec `emit`. */
export function createFakeNative() {
  const listeners = new Map<string, Set<Listener>>();
  const api = {
    startTrip: jest.fn(async () => {}),
    stopTrip: jest.fn(async () => {}),
    getActiveTrip: jest.fn(async () => null as unknown),
    updateTripStatus: jest.fn(async () => {}),
    endTripStatus: jest.fn(async () => {}),
    playAlarm: jest.fn(async () => {}),
    stopAlarm: jest.fn(async () => {}),
    preview: jest.fn(async () => {}),
    stopPreview: jest.fn(async () => {}),
    scheduleSafetyNet: jest.fn(async () => {}),
    cancelSafetyNet: jest.fn(async () => {}),
    getAudioRoute: jest.fn(async () => ({ headphones: false, kind: 'none' })),
    getMediaVolume: jest.fn(async () => 0.5),
    getPermissionStatus: jest.fn(async () => 'granted'),
    requestPermission: jest.fn(async () => 'denied'),
    openPermissionSettings: jest.fn(async () => {}),
    getDeviceInfo: jest.fn(async () => ({
      platform: 'android',
      osVersion: '12',
      manufacturer: 'oneplus',
      model: 'GM1903',
    })),
    addListener: jest.fn((name: string, listener: Listener) => {
      const set = listeners.get(name) ?? new Set<Listener>();
      set.add(listener);
      listeners.set(name, set);
      return { remove: () => set.delete(listener) };
    }),
  };
  const emit = (name: string, payload: unknown) => {
    for (const listener of listeners.get(name) ?? []) (listener as (p: unknown) => void)(payload);
  };
  const listenerCount = (name: string) => listeners.get(name)?.size ?? 0;
  return { api, native: api as unknown as SomnibusNativeApi, emit, listenerCount };
}
