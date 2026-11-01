import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme, useWindowDimensions } from 'react-native';

import {
  colors,
  durations,
  LARGE_TEXT_THRESHOLD,
  radii,
  spacing,
  touch,
  typography,
  type ColorScheme,
  type ColorTokens,
} from './tokens';
import { useReduceMotion } from './useReduceMotion';

export interface Theme {
  readonly scheme: ColorScheme;
  readonly colors: ColorTokens;
  readonly spacing: typeof spacing;
  readonly radii: typeof radii;
  readonly touch: typeof touch;
  readonly typography: typeof typography;
  /** Durées d'animation ; toutes à 0 si « Réduire les animations » est actif. */
  readonly durations: { readonly fast: number; readonly normal: number };
  /** Facteur de taille de police du système (1 = standard). */
  readonly fontScale: number;
  /** Texte agrandi : les mises en page passent en une colonne. */
  readonly largeText: boolean;
  readonly reduceMotion: boolean;
}

export function createTheme(options: {
  scheme: ColorScheme;
  fontScale?: number;
  reduceMotion?: boolean;
}): Theme {
  const fontScale = options.fontScale ?? 1;
  const reduceMotion = options.reduceMotion ?? false;
  return {
    scheme: options.scheme,
    colors: colors[options.scheme],
    spacing,
    radii,
    touch,
    typography,
    durations: reduceMotion
      ? { fast: 0, normal: 0 }
      : { fast: durations.fast, normal: durations.normal },
    fontScale,
    largeText: fontScale >= LARGE_TEXT_THRESHOLD,
    reduceMotion,
  };
}

const ThemeContext = createContext<Theme | null>(null);

export interface ThemeProviderProps {
  readonly children: ReactNode;
  /** Force un schéma (tests, aperçus). Par défaut : celui du système, sombre si inconnu. */
  readonly scheme?: ColorScheme;
}

export function ThemeProvider({ children, scheme }: ThemeProviderProps) {
  const systemScheme = useColorScheme();
  const { fontScale } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const resolved: ColorScheme = scheme ?? (systemScheme === 'light' ? 'light' : 'dark');

  const theme = useMemo(
    () => createTheme({ scheme: resolved, fontScale, reduceMotion }),
    [resolved, fontScale, reduceMotion],
  );

  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  if (theme === null) {
    throw new Error('useTheme() doit être utilisé sous <ThemeProvider>.');
  }
  return theme;
}
