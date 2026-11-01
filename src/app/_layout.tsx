import { router, Stack, useRootNavigationState } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useMemo } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { createRuntimeServices } from '@/bootstrap/runtime';
import { PreferencesProvider, ServicesProvider } from '@/state';
import { runtimePreferences } from '@/state/runtimePreferences';
import { useTripNavigation, type TripNavigation } from '@/ui/connected/useTripNavigation';
import { StatusScreen } from '@/ui/screens/StatusScreen';
import { ThemeProvider, useTheme } from '@/ui/theme';

/** L'accueil reste sous les écrans ouverts par lien profond (alarme lancée par une notification). */
export const unstable_settings = { anchor: 'index' };

const navigation: TripNavigation = {
  showTrip: () => {
    router.dismissTo('/');
    router.push('/trip/active');
  },
  showAlarm: () => router.push('/alarm'),
  showHome: () => router.dismissTo('/'),
};

function AppStack() {
  const { colors } = useTheme();
  const rootState = useRootNavigationState();
  useTripNavigation(navigation, rootState?.key !== undefined);

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen
        name="alarm"
        options={{
          presentation: 'fullScreenModal',
          animation: 'fade',
          gestureEnabled: false,
          fullScreenGestureEnabled: false,
          contentStyle: { backgroundColor: colors.alarmBg },
        }}
      />
      <Stack.Screen name="trip/active" options={{ gestureEnabled: false }} />
    </Stack>
  );
}

function ThemedRoot() {
  const { colors, scheme } = useTheme();
  const preferences = useMemo(() => runtimePreferences(), []);

  // Fond natif de la fenêtre : pas de flash blanc entre deux écrans ni au chargement.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.bg).catch(() => undefined);
  }, [colors.bg]);

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <PreferencesProvider preferences={preferences}>
        <ServicesProvider
          create={createRuntimeServices}
          fallback={<StatusScreen kind="loading" message="Chargement du réseau…" />}
          renderError={(error) => (
            <StatusScreen
              kind="error"
              title="Somnibus ne peut pas démarrer"
              message="Les données du réseau embarquées dans l’app sont illisibles. Réinstalle l’app ou signale le problème."
              detail={error.message}
            />
          )}
        >
          <AppStack />
        </ServicesProvider>
      </PreferencesProvider>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <ThemedRoot />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
