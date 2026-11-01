import type {
  DestinationPickerScreenProps,
  PickerStation,
} from '../screens/DestinationPickerScreen';
import type { LinePickerScreenProps } from '../screens/LinePickerScreen';
import { findLine, LINE_GROUPS, RECENT_LINES, stationId, stationsOf } from './sampleData';

/** Aperçu du choix de ligne. */
export function useLinePickerPreview(): Pick<LinePickerScreenProps, 'recent' | 'groups'> {
  return { recent: RECENT_LINES, groups: LINE_GROUPS };
}

/** Aperçu du choix de station. La station « ici » est Nation (ou Châtelet–Les Halles sur le RER B). */
export function useStationPickerPreview(
  lineId: string | undefined,
): Pick<DestinationPickerScreenProps, 'line' | 'stations'> {
  const line = findLine(lineId);
  const here = line.shortName === 'B' ? 'Châtelet–Les Halles' : 'Nation';
  const stations: PickerStation[] = stationsOf(line).map((name) => ({
    id: stationId(name),
    name,
    isHere: name === here,
  }));
  return { line, stations };
}
