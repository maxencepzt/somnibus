/**
 * Contraste WCAG 2.x entre deux couleurs opaques "#RRGGBB" (ou "#RGB").
 * Utilisé par les tests de tokens et pour choisir le texte posé sur une couleur de ligne.
 */

export const WCAG_AA_NORMAL = 4.5;
export const WCAG_AA_LARGE = 3;
/** Composants d'interface et objets graphiques (WCAG 1.4.11). */
export const WCAG_AA_UI = 3;

export const BLACK = '#000000';
export const WHITE = '#FFFFFF';

function parseHex(color: string): readonly [number, number, number] {
  const hex = color.trim().replace(/^#/, '');
  const full =
    hex.length === 3
      ? hex
          .split('')
          .map((c) => c + c)
          .join('')
      : hex;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    throw new Error(`Couleur invalide : "${color}" (attendu "#RRGGBB")`);
  }
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Luminance relative WCAG, de 0 (noir) à 1 (blanc). */
export function relativeLuminance(color: string): number {
  const [r, g, b] = parseHex(color);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** Rapport de contraste WCAG, de 1 à 21. L'ordre des arguments est indifférent. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [light, dark] = la > lb ? [la, lb] : [lb, la];
  return (light + 0.05) / (dark + 0.05);
}

/**
 * Texte lisible posé sur `background` : noir ou blanc, celui qui contraste le plus.
 * `preferred` (ex. la couleur de texte fournie par les données) est gardée si elle atteint `minRatio`.
 */
export function readableTextOn(
  background: string,
  preferred?: string,
  minRatio: number = WCAG_AA_NORMAL,
): string {
  if (preferred !== undefined && isValidHex(preferred)) {
    if (contrastRatio(preferred, background) >= minRatio) return preferred;
  }
  return contrastRatio(BLACK, background) >= contrastRatio(WHITE, background) ? BLACK : WHITE;
}

export function isValidHex(color: string): boolean {
  return /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color.trim());
}
