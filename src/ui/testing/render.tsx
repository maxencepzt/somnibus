import { render, type RenderOptions } from '@testing-library/react-native';
import type { ReactElement, ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '../theme';
import type { ColorScheme } from '../theme';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

export function TestProviders({
  children,
  scheme = 'dark',
}: {
  readonly children: ReactNode;
  readonly scheme?: ColorScheme;
}) {
  return (
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider scheme={scheme}>{children}</ThemeProvider>
    </SafeAreaProvider>
  );
}

/** `render` de Testing Library, sous thème et zone sûre. */
export function renderWithTheme(
  ui: ReactElement,
  options: { scheme?: ColorScheme } & Omit<RenderOptions, 'wrapper'> = {},
) {
  const { scheme = 'dark', ...rest } = options;
  return render(ui, {
    ...rest,
    wrapper: ({ children }: { children: ReactNode }) => (
      <TestProviders scheme={scheme}>{children}</TestProviders>
    ),
  });
}
