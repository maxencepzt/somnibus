/**
 * Design tokens de Somnibus.
 *
 * Palette pensée pour la nuit et les tunnels : sombre profond mais pas noir pur (moins d'éblouissement
 * et de « smearing » OLED), texte blanc cassé chaud, accent ambre lisible même écran au minimum.
 * L'écran d'alarme est volontairement à part : jaune vif et presque noir, contraste maximal, identique
 * dans les deux thèmes.
 *
 * Chaque paire texte/fond utilisée par les composants est vérifiée par `tokens.test.ts`.
 */

export type ColorScheme = 'light' | 'dark';

export interface ColorTokens {
  /** Fond de l'application. */
  readonly bg: string;
  /** Cartes, lignes de liste, champs. */
  readonly surface: string;
  /** Surface pressée ou mise en avant (segment choisi, piste du bouton maintenu). */
  readonly surfaceRaised: string;
  /** Bordures et séparateurs porteurs de sens (≥ 3:1 sur bg et surface). */
  readonly border: string;
  readonly text: string;
  readonly textMuted: string;
  /** Remplissage de l'action principale. */
  readonly accent: string;
  /** Texte et icônes posés sur `accent`. */
  readonly onAccent: string;
  /** Accent utilisé comme couleur de texte (liens, « Corriger › ») sur bg et surface. */
  readonly accentText: string;
  /** Texte d'erreur ou d'action destructive sur bg et surface. */
  readonly danger: string;
  /** Bandeau d'avertissement. */
  readonly warningSurface: string;
  readonly onWarningSurface: string;
  /** Bouton « appui maintenu » : piste, remplissage et libellé (lisible sur les deux). */
  readonly holdTrack: string;
  readonly holdFill: string;
  readonly onHold: string;
  /** Voile derrière une feuille. Non textuel. */
  readonly scrim: string;
  /** Écran d'alarme. */
  readonly alarmBg: string;
  readonly onAlarm: string;
  readonly alarmButton: string;
  readonly onAlarmButton: string;
}

const alarm = {
  alarmBg: '#FFD23F',
  onAlarm: '#111111',
  alarmButton: '#111111',
  onAlarmButton: '#FFD23F',
} as const;

export const darkColors: ColorTokens = {
  bg: '#0E1322',
  surface: '#191F33',
  surfaceRaised: '#242B44',
  border: '#6B7496',
  text: '#F3EFE6',
  textMuted: '#A7AEC4',
  accent: '#FFB547',
  onAccent: '#1B1305',
  accentText: '#FFB547',
  danger: '#FF8A7A',
  warningSurface: '#3A2C0E',
  onWarningSurface: '#FFE3A3',
  holdTrack: '#2A3150',
  holdFill: '#9A2E22',
  onHold: '#F3EFE6',
  scrim: 'rgba(0, 0, 0, 0.6)',
  ...alarm,
};

export const lightColors: ColorTokens = {
  bg: '#F6F3EC',
  surface: '#FFFFFF',
  surfaceRaised: '#EAE6DC',
  border: '#767B8F',
  text: '#141828',
  textMuted: '#4F566E',
  accent: '#9C4D00',
  onAccent: '#FFFFFF',
  accentText: '#8A4400',
  danger: '#B3261E',
  warningSurface: '#FFE7A8',
  onWarningSurface: '#4A3300',
  holdTrack: '#3A4058',
  holdFill: '#B3261E',
  onHold: '#FFFFFF',
  scrim: 'rgba(20, 24, 40, 0.5)',
  ...alarm,
};

export const colors: Readonly<Record<ColorScheme, ColorTokens>> = {
  dark: darkColors,
  light: lightColors,
};

export const spacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const radii = {
  sm: 8,
  md: 16,
  lg: 24,
  pill: 999,
} as const;

/** Tailles minimales des zones tactiles, en points. */
export const touch = {
  /** Toute zone tactile. */
  min: 48,
  /** Élément de liste. */
  row: 56,
  /** Action principale en bas d'écran. */
  primary: 64,
  /** Carte de favori. */
  card: 88,
} as const;

export const durations = {
  fast: 150,
  normal: 250,
  /** Appui maintenu pour confirmer un arrêt. */
  hold: 1000,
} as const;

export type FontWeight = '400' | '600' | '700' | '800';

export interface TypeStyle {
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly fontWeight: FontWeight;
  /**
   * Plafond du grossissement système. `undefined` : pas de plafond (le texte courant suit toute
   * la plage de la taille dynamique). Les très grandes tailles sont plafonnées pour rester à l'écran.
   */
  readonly maxFontSizeMultiplier?: number;
  /** Grand texte au sens WCAG (≥ 18 pt, ou ≥ 14 pt en gras) : seuil de contraste 3:1. */
  readonly large: boolean;
  readonly letterSpacing?: number;
}

/**
 * Échelle typographique sur la police système (SF Pro / Roboto). Les tailles sont données à 100 % :
 * React Native applique lui-même le facteur de taille dynamique (`allowFontScaling`), on ne les
 * multiplie donc pas une seconde fois.
 */
export const typography = {
  display: {
    fontSize: 96,
    lineHeight: 104,
    fontWeight: '800',
    maxFontSizeMultiplier: 1.3,
    large: true,
    letterSpacing: -2,
  },
  alarm: {
    fontSize: 64,
    lineHeight: 70,
    fontWeight: '800',
    maxFontSizeMultiplier: 1.4,
    large: true,
    letterSpacing: -1,
  },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', maxFontSizeMultiplier: 2, large: true },
  headline: { fontSize: 20, lineHeight: 26, fontWeight: '700', large: true },
  button: { fontSize: 20, lineHeight: 26, fontWeight: '700', large: true },
  body: { fontSize: 17, lineHeight: 24, fontWeight: '400', large: false },
  bodyStrong: { fontSize: 17, lineHeight: 24, fontWeight: '600', large: false },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400', large: false },
  section: { fontSize: 13, lineHeight: 18, fontWeight: '700', large: false, letterSpacing: 0.6 },
} as const satisfies Record<string, TypeStyle>;

export type TypeVariant = keyof typeof typography;

/** Au-delà de ce facteur de taille de police, les mises en page passent en une colonne. */
export const LARGE_TEXT_THRESHOLD = 1.3;
