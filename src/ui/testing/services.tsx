/**
 * Banc de test des écrans branchés : vrais services (TripController, dépôts) sur le réseau de
 * fixture, avec les faux adaptateurs de `createServices({ native: null })` exposés pour piloter
 * permissions, écouteurs, position et alarmes natives.
 */
import { render, type RenderOptions } from '@testing-library/react-native';
import type { ReactElement, ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type {
  FakeAlarmPlayer,
  FakeAudioRouteMonitor,
  FakeDeviceInfoProvider,
  FakePermissionsGateway,
  FakeTripTracker,
} from '@/adapters/fake';
import { FakeClock, InMemoryKeyValueStore } from '@/adapters/fake';
import { FakeCurrentPositionProvider } from '@/adapters/location';
import { BundledNetworkRepository } from '@/adapters/network';
import { createServices, type Services } from '@/bootstrap';
import type { CurrentPosition } from '@/application';
import type { PermissionKind } from '@/domain';
import { StaticServicesProvider, type PreferencesRepository, type RestoreStatus } from '@/state';

import fixture from '../../../fixtures/network.fixture.json';
import { ThemeProvider } from '../theme';

export const METRO_1 = 'IDFM:C01371';
export const RER_B = 'IDFM:C01743';
export const STATIONS = {
  nation: 'IDFM:71673',
  porteDeVincennes: 'IDFM:71663',
  gareDeLyon: 'IDFM:73626',
  laDefense: 'IDFM:71517',
  esplanade: 'IDFM:71485',
  pontDeNeuilly: 'IDFM:71442',
  lesSablons: 'IDFM:425779',
} as const;

/** Position à quelques mètres de Nation. */
export const NEAR_NATION: CurrentPosition = {
  position: { lat: 48.8476, lon: 2.3956 },
  accuracyMeters: 20,
  timestamp: Date.UTC(2026, 10, 2, 7, 30),
};

export interface TestRig {
  readonly services: Services;
  readonly store: InMemoryKeyValueStore;
  readonly preferences: PreferencesRepository;
  readonly clock: FakeClock;
  readonly permissions: FakePermissionsGateway;
  readonly player: FakeAlarmPlayer;
  readonly audio: FakeAudioRouteMonitor;
  readonly device: FakeTripTracker;
  readonly deviceInfo: FakeDeviceInfoProvider;
  readonly positions: FakeCurrentPositionProvider;
  dispose(): void;
}

const LOCATION_AND_ALARMS: readonly PermissionKind[] = [
  'locationForeground',
  'locationAlways',
  'notifications',
  'alarms',
];

export async function createTestRig(
  options: {
    position?: CurrentPosition | null;
    grant?: readonly PermissionKind[];
    onboardingDone?: boolean;
  } = {},
): Promise<TestRig> {
  const store = new InMemoryKeyValueStore();
  const clock = new FakeClock();
  const positions = new FakeCurrentPositionProvider(options.position ?? null);
  let counter = 0;
  const services = await createServices({
    native: null,
    store,
    networkRepository: new BundledNetworkRepository(() => fixture as unknown),
    positions,
    clock,
    newId: () => `id-${(counter += 1)}`,
  });
  const permissions = services.permissions as FakePermissionsGateway;
  for (const kind of options.grant ?? LOCATION_AND_ALARMS)
    permissions.statuses.set(kind, 'granted');
  const { preferences } = services;
  if (options.onboardingDone !== false) preferences.setOnboardingDone();
  return {
    services,
    store,
    preferences,
    clock,
    permissions,
    player: services.player as FakeAlarmPlayer,
    audio: services.audio as FakeAudioRouteMonitor,
    // Le traceur réel (ici un faux) est privé dans SwitchableTripTracker.
    device: (services.tracking as unknown as { device: FakeTripTracker }).device,
    deviceInfo: services.deviceInfo as FakeDeviceInfoProvider,
    positions,
    dispose: () => services.trip.dispose(),
  };
}

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

export function RigProviders({
  rig,
  restore,
  children,
}: {
  rig: TestRig;
  restore?: RestoreStatus;
  children: ReactNode;
}) {
  return (
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider scheme="dark">
        <StaticServicesProvider services={rig.services} {...(restore ? { restore } : {})}>
          {children}
        </StaticServicesProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

export function renderWithRig(
  ui: ReactElement,
  rig: TestRig,
  options: Omit<RenderOptions, 'wrapper'> = {},
) {
  return render(ui, {
    ...options,
    wrapper: ({ children }: { children: ReactNode }) => (
      <RigProviders rig={rig}>{children}</RigProviders>
    ),
  });
}

export function rigWrapper(rig: TestRig, restore?: RestoreStatus) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <RigProviders rig={rig} {...(restore ? { restore } : {})}>
        {children}
      </RigProviders>
    );
  };
}
