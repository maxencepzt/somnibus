import type { GeoPoint } from '@/domain/geo/types';
import type {
  NativeAlarmSource,
  RestoredTrip,
  TrackingError,
  TrackingSession,
  TripTracker,
  Unsubscribe,
} from '@/domain/ports';
import type { PlannedStop } from '@/domain/planning/types';
import type { EpochMs } from '@/domain/shared/time';
import type { LocationFix } from '@/domain/trigger/types';

import { Emitter } from '../fake/emitter';

export interface SimulationOptions {
  /** Facteur d'accélération du temps de trajet (60 = une minute de trajet par seconde). */
  readonly speedFactor: number;
  /** Intervalle réel entre deux positions simulées. */
  readonly intervalMs: number;
  /** Précision annoncée, pour imiter le réseau mobile sous terre. */
  readonly accuracyMeters: number;
  /** Proportion de positions perdues (tunnel), entre 0 et 1, appliquée de façon déterministe. */
  readonly dropEvery: number;
  readonly now: () => EpochMs;
}

export const DEFAULT_SIMULATION: Omit<SimulationOptions, 'now'> = {
  speedFactor: 30,
  intervalMs: 1000,
  accuracyMeters: 350,
  dropEvery: 4,
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Position interpolée le long des arrêts après `elapsedSeconds` de trajet (temps simulé). */
export function positionAt(stops: readonly PlannedStop[], elapsedSeconds: number): GeoPoint {
  const first = stops[0];
  if (!first) throw new Error('positionAt: plan sans arrêt');
  if (elapsedSeconds <= 0) return first.position;
  for (let i = 1; i < stops.length; i += 1) {
    const prev = stops[i - 1];
    const next = stops[i];
    if (!prev || !next) break;
    if (elapsedSeconds <= next.secondsFromOrigin) {
      const span = next.secondsFromOrigin - prev.secondsFromOrigin;
      const t = span <= 0 ? 1 : (elapsedSeconds - prev.secondsFromOrigin) / span;
      return {
        lat: lerp(prev.position.lat, next.position.lat, t),
        lon: lerp(prev.position.lon, next.position.lon, t),
      };
    }
  }
  return (stops[stops.length - 1] ?? first).position;
}

/**
 * Remplace la localisation native par un trajet rejoué en accéléré. Le reste (alarme, filet,
 * statut) reste natif : on entend et on sent la vraie alarme sans descendre dans le métro.
 */
export class SimulatedTripTracker implements TripTracker {
  private readonly fixes = new Emitter<LocationFix>();
  private readonly nativeAlarms = new Emitter<{
    readonly source: NativeAlarmSource;
    readonly at: EpochMs;
  }>();
  private readonly errors = new Emitter<TrackingError>();
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly options: SimulationOptions) {}

  async start(session: TrackingSession): Promise<void> {
    await this.stop();
    const startedAt = this.options.now();
    const { stops } = session.plan;
    const end = stops[stops.length - 1]?.secondsFromOrigin ?? 0;
    let tick = 0;
    this.timer = setInterval(() => {
      tick += 1;
      const elapsed = ((this.options.now() - startedAt) / 1000) * this.options.speedFactor;
      if (elapsed > end + 60) {
        void this.stop();
        return;
      }
      if (this.options.dropEvery > 0 && tick % this.options.dropEvery === 0) return;
      this.fixes.emit({
        position: positionAt(stops, elapsed),
        accuracyMeters: this.options.accuracyMeters,
        timestamp: this.options.now(),
        source: 'network',
      });
    }, this.options.intervalMs);
  }

  async stop(): Promise<void> {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  async restore(): Promise<RestoredTrip | null> {
    return null;
  }

  onFix(listener: (fix: LocationFix) => void): Unsubscribe {
    return this.fixes.subscribe(listener);
  }

  onNativeAlarm(
    listener: (event: { readonly source: NativeAlarmSource; readonly at: EpochMs }) => void,
  ): Unsubscribe {
    return this.nativeAlarms.subscribe(listener);
  }

  onError(listener: (error: TrackingError) => void): Unsubscribe {
    return this.errors.subscribe(listener);
  }
}
