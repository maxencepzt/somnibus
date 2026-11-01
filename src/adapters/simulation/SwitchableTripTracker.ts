import type {
  NativeAlarmSource,
  RestoredTrip,
  TrackingError,
  TrackingSession,
  TripTracker,
  Unsubscribe,
} from '@/domain/ports';
import type { EpochMs } from '@/domain/shared/time';
import type { LocationFix } from '@/domain/trigger/types';

export type TrackingSource = 'device' | 'simulated';

/**
 * Aiguille le suivi vers le vrai traceur ou le traceur simulé. Le choix est figé au démarrage
 * d'un trajet : changer de source pendant un trajet n'a d'effet qu'au suivant.
 */
export class SwitchableTripTracker implements TripTracker {
  private source: TrackingSource = 'device';
  private activeSourceValue: TrackingSource = 'device';
  private active: TripTracker;

  constructor(
    private readonly device: TripTracker,
    private readonly simulated: TripTracker,
  ) {
    this.active = device;
  }

  /** Source choisie pour le prochain trajet. */
  get currentSource(): TrackingSource {
    return this.source;
  }

  /** Source du trajet en cours (figée à son démarrage). */
  get activeSource(): TrackingSource {
    return this.activeSourceValue;
  }

  use(source: TrackingSource): void {
    this.source = source;
  }

  start(session: TrackingSession): Promise<void> {
    this.activeSourceValue = this.source;
    this.active = this.source === 'device' ? this.device : this.simulated;
    return this.active.start(session);
  }

  stop(): Promise<void> {
    return this.active.stop();
  }

  /** Seul le vrai traceur persiste un trajet. */
  restore(): Promise<RestoredTrip | null> {
    this.active = this.device;
    this.activeSourceValue = 'device';
    return this.device.restore();
  }

  onFix(listener: (fix: LocationFix) => void): Unsubscribe {
    return this.both((t) => t.onFix((fix) => (t === this.active ? listener(fix) : undefined)));
  }

  onNativeAlarm(
    listener: (event: { readonly source: NativeAlarmSource; readonly at: EpochMs }) => void,
  ): Unsubscribe {
    return this.both((t) => t.onNativeAlarm(listener));
  }

  onError(listener: (error: TrackingError) => void): Unsubscribe {
    return this.both((t) => t.onError((e) => (t === this.active ? listener(e) : undefined)));
  }

  private both(subscribe: (tracker: TripTracker) => Unsubscribe): Unsubscribe {
    const unsubscribers = [subscribe(this.device), subscribe(this.simulated)];
    return () => unsubscribers.forEach((u) => u());
  }
}
