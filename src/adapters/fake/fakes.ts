import type { AlarmProgram, AlarmSettings, AudioRoute } from '@/domain/alarm/types';
import type { Favorite } from '@/domain/favorites/types';
import type { JournalEntry, JournalTrip } from '@/domain/journal/types';
import type {
  AlarmPlayer,
  AlarmPlayerEvent,
  AudioRouteMonitor,
  Clock,
  DeviceInfo,
  DeviceInfoProvider,
  FavoritesRepository,
  KeyValueStore,
  NativeAlarmSource,
  PermissionKind,
  PermissionStatus,
  PermissionsGateway,
  PreviewRequest,
  RestoredTrip,
  SafetyNetScheduler,
  SettingsRepository,
  TrackingError,
  TrackingSession,
  TripJournalRepository,
  TripStatusPresenter,
  TripTracker,
} from '@/domain/ports';
import type { EpochMs } from '@/domain/shared/time';
import type { LocationFix } from '@/domain/trigger/types';
import type { TripStatus } from '@/domain/trip/types';

import { Emitter } from './emitter';

export class FakeClock implements Clock {
  constructor(private current: EpochMs = Date.UTC(2026, 10, 2, 7, 30)) {}
  now(): EpochMs {
    return this.current;
  }
  set(at: EpochMs): void {
    this.current = at;
  }
  advance(ms: number): void {
    this.current += ms;
  }
}

export class InMemoryKeyValueStore implements KeyValueStore {
  private readonly data = new Map<string, string>();
  get<T>(key: string): T | null {
    const raw = this.data.get(key);
    return raw === undefined ? null : (JSON.parse(raw) as T);
  }
  set<T>(key: string, value: T): void {
    this.data.set(key, JSON.stringify(value));
  }
  remove(key: string): void {
    this.data.delete(key);
  }
}

export class FakeTripTracker implements TripTracker {
  readonly fixes = new Emitter<LocationFix>();
  readonly nativeAlarms = new Emitter<{
    readonly source: NativeAlarmSource;
    readonly at: EpochMs;
  }>();
  readonly errors = new Emitter<TrackingError>();
  session: TrackingSession | null = null;
  restorable: RestoredTrip | null = null;
  startCount = 0;

  async start(session: TrackingSession): Promise<void> {
    this.session = session;
    this.startCount += 1;
  }
  async stop(): Promise<void> {
    this.session = null;
  }
  async restore(): Promise<RestoredTrip | null> {
    return this.restorable;
  }
  onFix(listener: (fix: LocationFix) => void) {
    return this.fixes.subscribe(listener);
  }
  onNativeAlarm(
    listener: (event: { readonly source: NativeAlarmSource; readonly at: EpochMs }) => void,
  ) {
    return this.nativeAlarms.subscribe(listener);
  }
  onError(listener: (error: TrackingError) => void) {
    return this.errors.subscribe(listener);
  }
}

export class FakeAlarmPlayer implements AlarmPlayer {
  readonly events = new Emitter<AlarmPlayerEvent>();
  playing: AlarmProgram | null = null;
  previews: PreviewRequest[] = [];

  async play(program: AlarmProgram): Promise<void> {
    this.playing = program;
  }
  async stop(): Promise<void> {
    this.playing = null;
  }
  async preview(request: PreviewRequest): Promise<void> {
    this.previews.push(request);
  }
  async stopPreview(): Promise<void> {}
  onEvent(listener: (event: AlarmPlayerEvent) => void) {
    return this.events.subscribe(listener);
  }
}

export class FakeAudioRouteMonitor implements AudioRouteMonitor {
  readonly changes = new Emitter<AudioRoute>();
  constructor(
    public route: AudioRoute = { headphones: true, kind: 'bluetooth' },
    public volume = 0.6,
  ) {}
  async current(): Promise<AudioRoute> {
    return this.route;
  }
  async mediaVolume(): Promise<number> {
    return this.volume;
  }
  onChange(listener: (route: AudioRoute) => void) {
    return this.changes.subscribe(listener);
  }
  /** Simule un branchement / débranchement. */
  setRoute(route: AudioRoute): void {
    this.route = route;
    this.changes.emit(route);
  }
}

export class FakeSafetyNetScheduler implements SafetyNetScheduler {
  scheduled: { at: EpochMs; title: string; body: string } | null = null;
  async schedule(at: EpochMs, title: string, body: string): Promise<void> {
    this.scheduled = { at, title, body };
  }
  async cancel(): Promise<void> {
    this.scheduled = null;
  }
}

export class FakeTripStatusPresenter implements TripStatusPresenter {
  current: TripStatus | null = null;
  history: TripStatus[] = [];
  async show(status: TripStatus): Promise<void> {
    this.current = status;
    this.history.push(status);
  }
  async update(status: TripStatus): Promise<void> {
    this.current = status;
    this.history.push(status);
  }
  async end(): Promise<void> {
    this.current = null;
  }
}

export class FakePermissionsGateway implements PermissionsGateway {
  readonly statuses = new Map<PermissionKind, PermissionStatus>();
  /** Réponse simulée de l'utilisateur à la prochaine demande. */
  answer: 'granted' | 'denied' = 'granted';
  settingsOpened: PermissionKind[] = [];

  async status(kind: PermissionKind): Promise<PermissionStatus> {
    return this.statuses.get(kind) ?? 'notDetermined';
  }
  async request(kind: PermissionKind): Promise<PermissionStatus> {
    this.statuses.set(kind, this.answer);
    return this.answer;
  }
  async openSettings(kind: PermissionKind): Promise<void> {
    this.settingsOpened.push(kind);
  }
}

export class FakeDeviceInfoProvider implements DeviceInfoProvider {
  constructor(
    public info: DeviceInfo = { platform: 'ios', osVersion: '27.0', manufacturer: 'apple' },
  ) {}
  async get(): Promise<DeviceInfo> {
    return this.info;
  }
}

export class InMemoryFavoritesRepository implements FavoritesRepository {
  private favorites: Favorite[] = [];
  list(): readonly Favorite[] {
    return [...this.favorites].sort((a, b) => a.order - b.order);
  }
  save(favorite: Favorite): void {
    this.favorites = [...this.favorites.filter((f) => f.id !== favorite.id), favorite];
  }
  remove(id: string): void {
    this.favorites = this.favorites.filter((f) => f.id !== id);
  }
  reorder(ids: readonly string[]): void {
    this.favorites = this.favorites.map((f) => {
      const index = ids.indexOf(f.id);
      return index === -1 ? f : { ...f, order: index };
    });
  }
}

export class InMemorySettingsRepository implements SettingsRepository {
  constructor(private settings: AlarmSettings) {}
  loadAlarmSettings(): AlarmSettings {
    return this.settings;
  }
  saveAlarmSettings(settings: AlarmSettings): void {
    this.settings = settings;
  }
}

export class InMemoryTripJournalRepository implements TripJournalRepository {
  private trips: JournalTrip[] = [];
  startTrip(id: string, at: EpochMs): void {
    this.trips = [...this.trips.filter((t) => t.id !== id), { id, startedAt: at, entries: [] }];
  }
  append(tripId: string, entry: JournalEntry): void {
    this.trips = this.trips.map((t) =>
      t.id === tripId ? { ...t, entries: [...t.entries, entry] } : t,
    );
  }
  list(): readonly JournalTrip[] {
    return this.trips;
  }
  export(tripId: string): string {
    return JSON.stringify(this.trips.find((t) => t.id === tripId) ?? null);
  }
  clear(): void {
    this.trips = [];
  }
}
