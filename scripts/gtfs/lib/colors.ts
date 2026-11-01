import type { TransitMode } from '../../../src/domain/network/types';

const HEX = /^#?([0-9A-Fa-f]{6})$/;

/** Couleurs de repli quand routes.txt n'en donne pas (gris neutre, texte blanc). */
export const DEFAULT_COLORS: Readonly<Record<TransitMode, { color: string; textColor: string }>> = {
  metro: { color: '#6E6E6E', textColor: '#FFFFFF' },
  rer: { color: '#6E6E6E', textColor: '#FFFFFF' },
  train: { color: '#6E6E6E', textColor: '#FFFFFF' },
  tram: { color: '#6E6E6E', textColor: '#FFFFFF' },
  bus: { color: '#6E6E6E', textColor: '#FFFFFF' },
};

export function normalizeColor(value: string | undefined): string | null {
  const match = HEX.exec((value ?? '').trim());
  return match?.[1] ? `#${match[1].toUpperCase()}` : null;
}

/** Luminance relative WCAG d'une couleur "#RRGGBB". */
function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** Texte noir ou blanc, celui qui contraste le mieux avec la couleur de fond. */
function readableText(background: string): string {
  const l = luminance(background);
  return (l + 0.05) / 0.05 >= 1.05 / (l + 0.05) ? '#000000' : '#FFFFFF';
}

export function lineColors(
  routeColor: string | undefined,
  routeTextColor: string | undefined,
  mode: TransitMode,
): { color: string; textColor: string } {
  const color = normalizeColor(routeColor);
  if (!color) return DEFAULT_COLORS[mode];
  return { color, textColor: normalizeColor(routeTextColor) ?? readableText(color) };
}
