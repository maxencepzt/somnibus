import * as Location from 'expo-location';

import type { CurrentPosition, CurrentPositionProvider } from '@/application/position';

type LocationApi = Pick<
  typeof Location,
  'getForegroundPermissionsAsync' | 'getLastKnownPositionAsync' | 'getCurrentPositionAsync'
>;

const toPosition = (location: Location.LocationObject): CurrentPosition => ({
  position: { lat: location.coords.latitude, lon: location.coords.longitude },
  accuracyMeters: location.coords.accuracy ?? 1000,
  timestamp: location.timestamp,
});

export interface PositionOptions {
  /** Âge maximal accepté pour une position en cache. */
  readonly maxAgeMs: number;
  /** Délai maximal pour obtenir une position fraîche. */
  readonly timeoutMs: number;
}

const DEFAULTS: PositionOptions = { maxAgeMs: 2 * 60_000, timeoutMs: 8_000 };

/**
 * Ne demande jamais la permission (c'est le rôle de l'onboarding) : renvoie null si elle manque.
 * Prend une position récente en cache si possible (instantané, marche sous terre), sinon en demande une.
 */
export class ExpoCurrentPositionProvider implements CurrentPositionProvider {
  constructor(
    private readonly api: LocationApi = Location,
    private readonly options: PositionOptions = DEFAULTS,
  ) {}

  async current(): Promise<CurrentPosition | null> {
    try {
      const permission = await this.api.getForegroundPermissionsAsync();
      if (!permission.granted) return null;
      const cached = await this.api.getLastKnownPositionAsync({ maxAge: this.options.maxAgeMs });
      if (cached) return toPosition(cached);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), this.options.timeoutMs);
      });
      const fresh = await Promise.race([
        this.api.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        timeout,
      ]).finally(() => clearTimeout(timer));
      return fresh ? toPosition(fresh) : null;
    } catch {
      return null;
    }
  }
}
