import type { AlarmTrigger } from '../trip/types';
import type { EpochMs } from '../shared/time';
import type { LocationFix } from '../trigger/types';

/** Journal de trajet local, exportable, pour calibrer les seuils avec de vrais trajets. */
export type JournalEntry =
  | { readonly kind: 'tripStarted'; readonly at: EpochMs; readonly summary: string }
  | {
      readonly kind: 'fix';
      readonly at: EpochMs;
      readonly fix: LocationFix;
      readonly distanceToWakeMeters: number;
    }
  | {
      readonly kind: 'progress';
      readonly at: EpochMs;
      readonly reachedIndex: number;
      readonly stationName: string;
    }
  | { readonly kind: 'alarm'; readonly at: EpochMs; readonly trigger: AlarmTrigger }
  | { readonly kind: 'headphonesLost'; readonly at: EpochMs }
  | { readonly kind: 'acknowledged'; readonly at: EpochMs }
  | { readonly kind: 'cancelled'; readonly at: EpochMs }
  | { readonly kind: 'note'; readonly at: EpochMs; readonly message: string };

export interface JournalTrip {
  readonly id: string;
  readonly startedAt: EpochMs;
  readonly entries: readonly JournalEntry[];
}
