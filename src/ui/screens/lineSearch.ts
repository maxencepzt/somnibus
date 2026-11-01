import type { TransitMode } from '@/domain/network/types';

const MODE_WORDS: Record<TransitMode, readonly string[]> = {
  metro: ['metro', 'm', 'ligne'],
  rer: ['rer'],
  train: ['train', 'transilien', 'ligne'],
  tram: ['tram', 'tramway'],
  bus: ['bus'],
};

/** Minuscules, sans accents ni espaces : « RER A » → « rera », « Métro 13 » → « metro13 ». */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[\s\-–—'’.]/g, '');
}

/** Rang de correspondance d'une ligne avec la recherche (plus petit = meilleur), ou null. */
export function lineMatchRank(
  line: { readonly shortName: string; readonly mode: TransitMode },
  query: string,
): number | null {
  const q = normalizeSearch(query);
  if (q === '') return 0;
  const short = normalizeSearch(line.shortName);
  const keys = [short, ...MODE_WORDS[line.mode].map((word) => word + short)];
  if (keys.includes(q)) return 0;
  if (keys.some((key) => key.startsWith(q))) return 1;
  return null;
}

/** Correspondance d'un nom de station, insensible aux accents, à la casse et aux tirets. */
export function stationMatches(name: string, query: string): boolean {
  const q = normalizeSearch(query);
  return q === '' || normalizeSearch(name).includes(q);
}
