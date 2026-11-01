import type { TransitMode } from '../../../src/domain/network/types';
import { err, ok, type Result } from '../../../src/domain/shared/result';

export const ALL_MODES: readonly TransitMode[] = ['metro', 'rer', 'train', 'tram', 'bus'];
export const DEFAULT_MODES: readonly TransitMode[] = ['metro', 'rer', 'train', 'tram'];

export interface RouteDescriptor {
  readonly routeType: string;
  readonly shortName: string;
  readonly longName: string;
}

const RER_SHORT_NAME = /^[A-E]$/;
const RER_LONG_NAME = /\bRER\b/i;

/**
 * Associe un route_type GTFS (de base ou étendu) à un mode Somnibus, ou `null` pour un mode ignoré.
 *
 * - 0 / 9xx tram → tram ; 1 / 4xx métro → metro ; 3, 11 / 7xx, 8xx bus et trolleybus → bus.
 * - 2 / 1xx rail : RER si route_short_name vaut A à E ou si le nom long contient « RER »,
 *   sinon train (Transilien, TER).
 * - Funiculaire (7, 14xx), téléphérique (6, 13xx), bateau (4, 12xx), tram à câble (5) : ignorés.
 *   Le funiculaire de Montmartre ne dessert que deux stations en 90 s : aucun intérêt pour un réveil.
 */
export function classifyRoute(route: RouteDescriptor): TransitMode | null {
  const type = Number.parseInt(route.routeType, 10);
  if (Number.isNaN(type)) return null;
  if (type === 0 || (type >= 900 && type < 1000)) return 'tram';
  if (type === 1 || (type >= 400 && type < 500)) return 'metro';
  if (type === 3 || type === 11 || (type >= 700 && type < 900)) return 'bus';
  if (type === 2 || (type >= 100 && type < 200)) {
    const isRer = RER_SHORT_NAME.test(route.shortName.trim()) || RER_LONG_NAME.test(route.longName);
    return isRer ? 'rer' : 'train';
  }
  return null;
}

/** Lit l'option `--modes` ("metro,rer,bus") ; l'ordre de sortie suit toujours ALL_MODES. */
export function parseModes(value: string | undefined): Result<readonly TransitMode[], string> {
  if (value === undefined) return ok(DEFAULT_MODES);
  const requested = value
    .split(',')
    .map((m) => m.trim())
    .filter((m) => m.length > 0);
  for (const mode of requested) {
    if (!ALL_MODES.includes(mode as TransitMode)) {
      return err(`mode inconnu "${mode}" (attendus : ${ALL_MODES.join(', ')})`);
    }
  }
  return ok(ALL_MODES.filter((m) => requested.includes(m)));
}
