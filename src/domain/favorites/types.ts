import type { WakeStopsBefore } from '../planning/types';
import type { LineId, StationId } from '../network/types';
import type { EpochMs } from '../shared/time';

export interface Favorite {
  readonly id: string;
  readonly lineId: LineId;
  /** null : origine déduite de la position au lancement. */
  readonly originId: StationId | null;
  readonly destinationId: StationId;
  readonly wakeStopsBefore: WakeStopsBefore;
  readonly createdAt: EpochMs;
  readonly lastUsedAt: EpochMs | null;
  /** Position dans la liste (croissant). */
  readonly order: number;
}
