/**
 * Passage du domaine aux view-models : libellés français, regroupements, formats.
 * Fonctions pures, testées à part.
 */
import {
  findLine,
  type AlarmSettings,
  type EpochMs,
  type Line,
  type LocationFix,
  type PlanError,
  type SoundId,
  type TransitMode,
  type TransitNetwork,
  type VibrationPatternId,
} from '@/domain';

import type { LineGroup, PickerLine } from '../screens/LinePickerScreen';
import type { SignalQuality } from '../screens/TripInProgressScreen';

export function toPickerLine(
  line: Pick<Line, 'id' | 'shortName' | 'mode' | 'color' | 'textColor'>,
): PickerLine {
  return {
    id: line.id,
    shortName: line.shortName,
    mode: line.mode,
    color: line.color,
    textColor: line.textColor,
  };
}

const MODE_ORDER: readonly { mode: TransitMode; title: string }[] = [
  { mode: 'metro', title: 'Métro' },
  { mode: 'rer', title: 'RER' },
  { mode: 'train', title: 'Train' },
  { mode: 'tram', title: 'Tram' },
  { mode: 'bus', title: 'Bus' },
];

const naturalCompare = (a: string, b: string) =>
  a.localeCompare(b, 'fr', { numeric: true, sensitivity: 'base' });

/** Lignes du réseau groupées par mode (métro, RER, train, tram, bus), triées « 1, 2, 3b, 10 ». */
export function lineGroupsOf(network: TransitNetwork): readonly LineGroup[] {
  return MODE_ORDER.map(({ mode, title }) => ({
    title,
    lines: network.lines
      .filter((line) => line.mode === mode)
      .sort((a, b) => naturalCompare(a.shortName, b.shortName))
      .map(toPickerLine),
  })).filter((group) => group.lines.length > 0);
}

/** Lignes distinctes des favoris, dans l'ordre des favoris. */
export function recentLinesOf(
  network: TransitNetwork,
  lineIds: readonly string[],
): readonly PickerLine[] {
  const seen = new Set<string>();
  const lines: PickerLine[] = [];
  for (const id of lineIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const line = findLine(network, id);
    if (line) lines.push(toPickerLine(line));
  }
  return lines;
}

export const stationName = (network: TransitNetwork, id: string): string =>
  network.stations[id]?.name ?? id;

const pad = (n: number) => String(n).padStart(2, '0');

/** Heure locale « HH:MM ». */
export function formatClock(at: EpochMs): string {
  const date = new Date(at);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** « 2 nov. 08:12 ». */
export function formatDateTime(at: EpochMs): string {
  const date = new Date(at);
  const months = [
    'janv.',
    'févr.',
    'mars',
    'avr.',
    'mai',
    'juin',
    'juil.',
    'août',
    'sept.',
    'oct.',
    'nov.',
    'déc.',
  ];
  return `${date.getDate()} ${months[date.getMonth()] ?? ''} ${formatClock(at)}`;
}

export const PRECISE_FIX_METERS = 50;
export const WEAK_FIX_METERS = 1_500;

/** Qualité du signal, dite en texte. */
export function signalOf(fix: LocationFix | null): { quality: SignalQuality; label: string } {
  if (fix === null) return { quality: 'none', label: 'aucune position pour l’instant' };
  if (fix.accuracyMeters <= PRECISE_FIX_METERS) return { quality: 'good', label: 'précis (GPS)' };
  if (fix.accuracyMeters <= WEAK_FIX_METERS) {
    return { quality: 'approximate', label: 'approximatif (réseau)' };
  }
  return { quality: 'none', label: 'faible' };
}

export const VIBRATION_LABELS: Readonly<Record<VibrationPatternId, string>> = {
  shortPulses: 'Impulsions courtes',
  longPulses: 'Impulsions longues',
  crescendo: 'Crescendo',
  heartbeat: 'Battement',
};

export const SOUND_LABELS: Readonly<Record<SoundId, string>> = {
  gentleChime: 'Carillon doux',
  classicAlarm: 'Réveil classique',
  risingTone: 'Tonalité montante',
};

/** « son + vibration, écouteurs seulement ». */
export function alarmSummaryOf(settings: AlarmSettings): string {
  const output =
    settings.output === 'vibration'
      ? 'vibration'
      : settings.output === 'sound'
        ? 'son'
        : 'son + vibration';
  return settings.output !== 'vibration' && settings.headphonesOnly
    ? `${output}, écouteurs seulement`
    : output;
}

/** Message clair pour une erreur de planification. */
export function planErrorMessage(error: PlanError): string {
  switch (error.code) {
    case 'UNKNOWN_LINE':
      return 'Cette ligne n’existe plus dans les données.';
    case 'UNKNOWN_STATION':
    case 'STATION_NOT_ON_LINE':
      return 'Cette station n’est pas desservie par la ligne.';
    case 'SAME_STATION':
      return 'Le départ et la destination sont la même station.';
    case 'ORIGIN_TOO_FAR':
      return `Tu es à ${(error.distanceMeters / 1000).toFixed(1).replace('.', ',')} km de la ligne : choisis ta station de départ.`;
    case 'NO_ROUTE':
      return 'Aucun train ne va de ce départ à cette destination.';
    case 'TOO_FEW_STOPS':
      return 'Trop peu d’arrêts entre le départ et la destination pour te réveiller avant.';
  }
}

/** Réseau de démonstration embarqué (quelques lignes seulement). */
export function isDemoNetwork(network: TransitNetwork): boolean {
  return network.source.feedVersion?.startsWith('demo') === true;
}

/** Message générique pour un résultat de démarrage inattendu. */
export function unexpectedStartMessage(outcome: unknown): string {
  const detail =
    typeof outcome === 'object' && outcome !== null
      ? ((outcome as { message?: unknown; error?: unknown }).message ??
        (outcome as { error?: unknown }).error)
      : undefined;
  const text =
    detail instanceof Error ? detail.message : typeof detail === 'string' ? detail : null;
  return text !== null
    ? `Le trajet n’a pas pu démarrer : ${text}`
    : 'Le trajet n’a pas pu démarrer. Réessaie dans un instant.';
}
