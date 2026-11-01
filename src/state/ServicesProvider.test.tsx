import { act, render, renderHook, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Text } from 'react-native';

import type { FakePermissionsGateway, FakeTripTracker } from '@/adapters/fake';
import { InMemoryKeyValueStore } from '@/adapters/fake';
import { FakeCurrentPositionProvider } from '@/adapters/location';
import { BundledNetworkRepository } from '@/adapters/network';
import { createServices, type Services } from '@/bootstrap';
import { buildAlarmProgramForPlan, DEFAULT_ALARM_SETTINGS, planTrip } from '@/domain';

import fixture from '../../fixtures/network.fixture.json';

import { useFavorites, useTripIssues, useTripState } from './hooks';
import {
  ServicesProvider,
  StaticServicesProvider,
  useRestoreStatus,
  useServices,
} from './ServicesProvider';

let counter = 0;
const NOW = Date.UTC(2026, 10, 2, 7, 30);

function services(): Promise<Services> {
  return createServices({
    native: null,
    store: new InMemoryKeyValueStore(),
    networkRepository: new BundledNetworkRepository(() => fixture as unknown),
    positions: new FakeCurrentPositionProvider(),
    clock: { now: () => NOW },
    newId: () => `id-${(counter += 1)}`,
  });
}

const deviceOf = (s: Services) => (s.tracking as unknown as { device: FakeTripTracker }).device;

function restorable(s: Services, alarming: boolean) {
  const plan = planTrip(
    s.network,
    {
      lineId: 'IDFM:C01371',
      destinationId: 'IDFM:71517',
      origin: { kind: 'station', stationId: 'IDFM:71673' },
      wakeStopsBefore: 1,
    },
    NOW,
  );
  if (!plan.ok) throw new Error('plan attendu');
  const program = buildAlarmProgramForPlan(
    DEFAULT_ALARM_SETTINGS,
    { headphones: true, kind: 'wired' },
    plan.value,
  );
  deviceOf(s).restorable = { sessionId: 'restored', plan: plan.value, program, alarming };
}

function Probe() {
  const state = useTripState();
  const restore = useRestoreStatus();
  const { preferences } = useServices();
  return (
    <Text>{`${state.phase} ${restore.status}${restore.status === 'done' ? ` ${String(restore.restored)}` : ''} ${String(preferences.isOnboardingDone())}`}</Text>
  );
}

describe('ServicesProvider', () => {
  it('renders the app as soon as services exist, then restores a riding trip', async () => {
    const s = await services();
    restorable(s, false);
    const view = await render(
      <ServicesProvider create={async () => s} fallback={<Text>…</Text>} renderError={() => null}>
        <Probe />
      </ServicesProvider>,
    );
    expect(await screen.findByText('riding done true false')).toBeOnTheScreen();
    await view.unmount();
  });

  it('restores a trip that is already ringing', async () => {
    const s = await services();
    restorable(s, true);
    const view = await render(
      <ServicesProvider create={async () => s} fallback={<Text>…</Text>} renderError={() => null}>
        <Probe />
      </ServicesProvider>,
    );
    expect(await screen.findByText('alarming done true false')).toBeOnTheScreen();
    await view.unmount();
  });

  it('keeps the app usable when the restore fails', async () => {
    const s = await services();
    deviceOf(s).restore = async () => {
      throw new Error('stockage natif illisible');
    };
    const onRestoreError = jest.fn();
    const view = await render(
      <ServicesProvider
        create={async () => s}
        fallback={<Text>…</Text>}
        renderError={() => <Text>fatal</Text>}
        onRestoreError={onRestoreError}
      >
        <Probe />
      </ServicesProvider>,
    );
    expect(await screen.findByText('idle failed false')).toBeOnTheScreen();
    expect(onRestoreError).toHaveBeenCalledWith(new Error('stockage natif illisible'));
    expect(screen.queryByText('fatal')).not.toBeOnTheScreen();
    await view.unmount();
  });

  it('shows the error screen when the services cannot be created', async () => {
    await render(
      <ServicesProvider
        create={async () => {
          throw new Error('réseau invalide');
        }}
        fallback={<Text>…</Text>}
        renderError={(e) => <Text>{e.message}</Text>}
      >
        <Probe />
      </ServicesProvider>,
    );
    expect(await screen.findByText('réseau invalide')).toBeOnTheScreen();
  });

  it('disposes without restoring when unmounted before creation ends', async () => {
    const s = await services();
    const restore = jest.spyOn(s.trip, 'restore');
    const dispose = jest.spyOn(s.trip, 'dispose');
    let resolve: (value: Services) => void = () => undefined;
    const view = await render(
      <ServicesProvider
        create={() => new Promise<Services>((r) => (resolve = r))}
        fallback={<Text>chargement</Text>}
        renderError={() => null}
      >
        <Probe />
      </ServicesProvider>,
    );
    expect(screen.getByText('chargement')).toBeOnTheScreen();
    await view.unmount();
    await act(async () => resolve(s));
    expect(dispose).toHaveBeenCalled();
    expect(restore).not.toHaveBeenCalled();
  });
});

describe('observable state', () => {
  function wrapperFor(s: Services) {
    return function Wrapper({ children }: { children: ReactNode }) {
      return <StaticServicesProvider services={s}>{children}</StaticServicesProvider>;
    };
  }

  it('reports a real tracking incident through useTripIssues', async () => {
    const s = await services();
    (s.permissions as FakePermissionsGateway).statuses.set('locationForeground', 'granted');
    const { result } = await renderHook(() => useTripIssues(), { wrapper: wrapperFor(s) });
    await act(async () => {
      const outcome = await s.trip.start(
        {
          lineId: 'IDFM:C01371',
          destinationId: 'IDFM:71517',
          origin: { kind: 'station', stationId: 'IDFM:71673' },
          wakeStopsBefore: 1,
        },
        DEFAULT_ALARM_SETTINGS,
        { confirmed: true },
      );
      expect(outcome.kind).toBe('started');
    });
    await act(async () => {
      deviceOf(s).errors.emit({ code: 'locationUnavailable', message: 'GPS perdu' });
    });
    expect(result.current).toEqual([
      expect.objectContaining({ kind: 'trackingLost', code: 'locationUnavailable' }),
    ]);
    s.trip.dispose();
  });

  it('shares favorites between screens', async () => {
    const s = await services();
    const home = await renderHook(() => useFavorites(), { wrapper: wrapperFor(s) });
    const summary = await renderHook(() => useFavorites(), { wrapper: wrapperFor(s) });
    await act(async () => {
      summary.result.current.add({
        lineId: 'IDFM:C01371',
        originId: 'IDFM:71673',
        destinationId: 'IDFM:71517',
        wakeStopsBefore: 1,
      });
    });
    expect(home.result.current.favorites).toHaveLength(1);
    s.trip.dispose();
  });
});
