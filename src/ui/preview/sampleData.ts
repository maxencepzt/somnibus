/**
 * Données d'exemple pour les aperçus (métro 1 Nation → La Défense, RER B).
 * Couleurs approximatives des lignes IDFM. À remplacer par le réseau réel à l'intégration.
 */
import type { FavoriteCardModel } from '../components/FavoriteCard';
import type { LineGroup, PickerLine } from '../screens/LinePickerScreen';

const metro = (id: string, shortName: string, color: string): PickerLine => ({
  id,
  shortName,
  mode: 'metro',
  color,
});
const rer = (id: string, shortName: string, color: string): PickerLine => ({
  id,
  shortName,
  mode: 'rer',
  color,
});

export const METRO_1 = metro('IDFM:C01371', '1', '#FFCD00');
export const RER_B = rer('IDFM:C01743', 'B', '#5291CE');

export const LINE_GROUPS: readonly LineGroup[] = [
  {
    title: 'Métro',
    lines: [
      METRO_1,
      metro('m2', '2', '#003CA6'),
      metro('m3', '3', '#837902'),
      metro('m3b', '3b', '#6EC4E8'),
      metro('m4', '4', '#CF009E'),
      metro('m5', '5', '#FF7E2E'),
      metro('m6', '6', '#6ECA97'),
      metro('m7', '7', '#FA9ABA'),
      metro('m7b', '7b', '#6ECA97'),
      metro('m8', '8', '#E19BDF'),
      metro('m9', '9', '#B6BD00'),
      metro('m10', '10', '#C9910D'),
      metro('m11', '11', '#704B1C'),
      metro('m12', '12', '#007852'),
      metro('m13', '13', '#6EC4E8'),
      metro('m14', '14', '#62259D'),
    ],
  },
  {
    title: 'RER',
    lines: [
      rer('ra', 'A', '#EB2132'),
      RER_B,
      rer('rc', 'C', '#FFCD00'),
      rer('rd', 'D', '#00814F'),
      rer('re', 'E', '#C04191'),
    ],
  },
  {
    title: 'Train · Tram',
    lines: [
      { id: 'th', shortName: 'H', mode: 'train', color: '#7B4339' },
      { id: 'tj', shortName: 'J', mode: 'train', color: '#CDCD00' },
      { id: 'tt1', shortName: 'T1', mode: 'tram', color: '#003CA6' },
      { id: 'tt3a', shortName: 'T3a', mode: 'tram', color: '#FF7E2E' },
    ],
  },
];

export const RECENT_LINES: readonly PickerLine[] = [METRO_1, RER_B, metro('m13', '13', '#6EC4E8')];

/** Métro 1, de Château de Vincennes à La Défense (ordre de la ligne). */
export const METRO_1_STATIONS: readonly string[] = [
  'Château de Vincennes',
  'Bérault',
  'Saint-Mandé',
  'Porte de Vincennes',
  'Nation',
  'Reuilly–Diderot',
  'Gare de Lyon',
  'Bastille',
  'Saint-Paul',
  'Hôtel de Ville',
  'Châtelet',
  'Louvre–Rivoli',
  'Palais Royal–Musée du Louvre',
  'Tuileries',
  'Concorde',
  'Champs-Élysées–Clemenceau',
  'Franklin D. Roosevelt',
  'George V',
  'Charles de Gaulle–Étoile',
  'Argentine',
  'Porte Maillot',
  'Les Sablons',
  'Pont de Neuilly',
  'Esplanade de la Défense',
  'La Défense',
];

export const RER_B_STATIONS: readonly string[] = [
  'Gare du Nord',
  'Châtelet–Les Halles',
  'Saint-Michel–Notre-Dame',
  'Luxembourg',
  'Port-Royal',
  'Denfert-Rochereau',
  'Cité Universitaire',
  'Gentilly',
  'Laplace',
  'Arcueil–Cachan',
  'Bagneux',
  'Bourg-la-Reine',
  'Parc de Sceaux',
  'La Croix de Berny',
  'Antony',
  'Fontaine Michalon',
  'Les Baconnets',
  'Massy-Verrières',
  'Massy-Palaiseau',
];

export const FAVORITES: readonly FavoriteCardModel[] = [
  {
    id: 'fav-m1',
    line: METRO_1,
    destinationName: 'La Défense',
    wakeStationName: 'Esplanade de la Défense',
    originName: 'Nation',
  },
  {
    id: 'fav-rb',
    line: RER_B,
    destinationName: 'Massy-Palaiseau',
    wakeStationName: 'Massy-Verrières',
    originName: 'Châtelet–Les Halles',
  },
];

export function findLine(lineId: string | undefined): PickerLine {
  const all = LINE_GROUPS.flatMap((g) => g.lines);
  return all.find((l) => l.id === lineId) ?? METRO_1;
}

export function stationsOf(line: PickerLine): readonly string[] {
  return line.id === RER_B.id ? RER_B_STATIONS : METRO_1_STATIONS;
}

/** Identifiant d'exemple d'une station : son nom. */
export const stationId = (name: string) => name;
