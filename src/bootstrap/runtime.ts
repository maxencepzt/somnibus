import { requireOptionalNativeModule, uuid } from 'expo';

import { ExpoCurrentPositionProvider } from '@/adapters/location';
import type { SomnibusNativeApi } from '@/adapters/native';
import { BundledNetworkRepository } from '@/adapters/network';
import { SqliteKeyValueStore } from '@/adapters/storage';

import { createServices, type Services } from './createServices';

/** Services réels de l'app : module natif si présent, stockage SQLite, réseau embarqué. */
export function createRuntimeServices(): Promise<Services> {
  return createServices({
    native: requireOptionalNativeModule<SomnibusNativeApi>('SomnibusNative'),
    store: new SqliteKeyValueStore(),
    networkRepository: new BundledNetworkRepository(),
    positions: new ExpoCurrentPositionProvider(),
    clock: { now: () => Date.now() },
    newId: () => uuid.v4(),
    onError: (error, context) => console.warn(`[somnibus] ${context}`, error),
  });
}
