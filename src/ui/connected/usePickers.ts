import { useEffect, useMemo, useState } from 'react';

import { findLine, lineStations, resolveOrigin, type StationId } from '@/domain';
import { useFavorites, useServices } from '@/state';

import type { PickerStation } from '../screens/DestinationPickerScreen';
import type { LinePickerScreenProps, PickerLine } from '../screens/LinePickerScreen';
import { lineGroupsOf, recentLinesOf, stationName, toPickerLine } from './format';

/** Choix de ligne : lignes du réseau par mode, récentes = lignes des favoris. */
export function useLinePickerViewModel(): Pick<LinePickerScreenProps, 'recent' | 'groups'> {
  const { network } = useServices();
  const { favorites } = useFavorites();
  return useMemo(
    () => ({
      groups: lineGroupsOf(network),
      recent: recentLinesOf(
        network,
        favorites.map((f) => f.lineId),
      ),
    }),
    [network, favorites],
  );
}

/**
 * Station la plus proche de la position courante sur la ligne, si elle est assez près pour
 * dire « ici » (même seuil que l'origine par position).
 */
export function useNearestStationId(lineId: string | undefined): StationId | null {
  const { network, positions } = useServices();
  const [nearest, setNearest] = useState<StationId | null>(null);

  useEffect(() => {
    let active = true;
    const line = lineId !== undefined ? findLine(network, lineId) : undefined;
    if (!line) return undefined;
    positions
      .current()
      .then((current) => {
        if (!active || current === null) return;
        const resolved = resolveOrigin(network, line.id, current.position);
        if (resolved.ok) setNearest(resolved.value.stationId);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [network, positions, lineId]);

  return nearest;
}

export interface StationPickerViewModel {
  readonly line: PickerLine;
  readonly stations: readonly PickerStation[];
}

/** Stations de la ligne dans l'ordre, la plus proche marquée « ici ». null si la ligne est inconnue. */
export function useStationPickerViewModel(
  lineId: string | undefined,
): StationPickerViewModel | null {
  const { network } = useServices();
  const here = useNearestStationId(lineId);
  return useMemo(() => {
    const line = lineId !== undefined ? findLine(network, lineId) : undefined;
    if (!line) return null;
    return {
      line: toPickerLine(line),
      stations: lineStations(line).map((id) => ({
        id,
        name: stationName(network, id),
        isHere: id === here,
      })),
    };
  }, [network, lineId, here]);
}
