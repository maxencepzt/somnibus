import {
  FakeAlarmPlayer,
  FakeAudioRouteMonitor,
  FakeDeviceInfoProvider,
  FakePermissionsGateway,
  FakeSafetyNetScheduler,
  FakeTripStatusPresenter,
  FakeTripTracker,
} from '@/adapters/fake';
import { createNativeAdapters, type SomnibusNativeApi } from '@/adapters/native';
import {
  DEFAULT_SIMULATION,
  SimulatedTripTracker,
  SwitchableTripTracker,
} from '@/adapters/simulation';
import {
  KvFavoritesRepository,
  KvSettingsRepository,
  KvTripJournalRepository,
} from '@/adapters/storage';
import {
  intervalTicker,
  TripController,
  type CurrentPositionProvider,
  type IdGenerator,
} from '@/application';
import {
  DEFAULT_ALARM_SETTINGS,
  type AlarmPlayer,
  type AudioRouteMonitor,
  type Clock,
  type DeviceInfoProvider,
  type FavoritesRepository,
  type KeyValueStore,
  type NetworkRepository,
  type PermissionsGateway,
  type SettingsRepository,
  type TransitNetwork,
  type TripJournalRepository,
} from '@/domain';
import { PreferencesRepository } from '@/state/PreferencesRepository';

/** Tout ce dont l'interface a besoin, construit une seule fois au démarrage. */
export interface Services {
  readonly network: TransitNetwork;
  readonly trip: TripController;
  readonly tracking: SwitchableTripTracker;
  readonly favorites: FavoritesRepository;
  readonly settings: SettingsRepository;
  readonly journal: TripJournalRepository;
  /** Préférences de l'interface (premier lancement…), sur le même stockage. */
  readonly preferences: PreferencesRepository;
  readonly permissions: PermissionsGateway;
  readonly deviceInfo: DeviceInfoProvider;
  readonly audio: AudioRouteMonitor;
  readonly player: AlarmPlayer;
  /** Position ponctuelle avant un trajet (station « ici », sens). */
  readonly positions: CurrentPositionProvider;
  /** Accès direct au module natif pour le banc d'essai ; null hors development build. */
  readonly native: SomnibusNativeApi | null;
  readonly clock: Clock;
  readonly newId: IdGenerator;
}

export interface ServicesConfig {
  /** null quand le module natif est absent (tests, Expo Go) : faux adaptateurs à la place. */
  readonly native: SomnibusNativeApi | null;
  readonly store: KeyValueStore;
  readonly networkRepository: NetworkRepository;
  readonly positions: CurrentPositionProvider;
  readonly clock: Clock;
  readonly newId: IdGenerator;
  readonly onError?: (error: unknown, context: string) => void;
}

export async function createServices(config: ServicesConfig): Promise<Services> {
  const network = await config.networkRepository.load();
  const ports = config.native
    ? createNativeAdapters(config.native)
    : {
        tracker: new FakeTripTracker(),
        alarmPlayer: new FakeAlarmPlayer(),
        audioRoutes: new FakeAudioRouteMonitor(),
        safetyNet: new FakeSafetyNetScheduler(),
        statusPresenter: new FakeTripStatusPresenter(),
        permissions: new FakePermissionsGateway(),
        deviceInfo: new FakeDeviceInfoProvider(),
      };

  const tracking = new SwitchableTripTracker(
    ports.tracker,
    new SimulatedTripTracker({ ...DEFAULT_SIMULATION, now: () => config.clock.now() }),
  );
  const journal = new KvTripJournalRepository(config.store);

  const trip = new TripController({
    network,
    tracker: tracking,
    player: ports.alarmPlayer,
    audio: ports.audioRoutes,
    safetyNet: ports.safetyNet,
    presenter: ports.statusPresenter,
    permissions: ports.permissions,
    journal,
    clock: config.clock,
    ticker: intervalTicker,
    newId: config.newId,
    onError: (error, command) => config.onError?.(error, `trip:${command}`),
  });

  return {
    network,
    trip,
    tracking,
    favorites: new KvFavoritesRepository(config.store),
    settings: new KvSettingsRepository(config.store, DEFAULT_ALARM_SETTINGS),
    journal,
    preferences: new PreferencesRepository(config.store),
    permissions: ports.permissions,
    deviceInfo: ports.deviceInfo,
    audio: ports.audioRoutes,
    player: ports.alarmPlayer,
    positions: config.positions,
    native: config.native,
    clock: config.clock,
    newId: config.newId,
  };
}
