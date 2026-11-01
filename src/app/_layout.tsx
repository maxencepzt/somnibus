import { router, Stack, useRootNavigationState } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { InvalidNetworkError } from '@/adapters/network';
import { createRuntimeServices } from '@/bootstrap/runtime';
import { ServicesProvider } from '@/state';
import { useTripNavigation, type TripNavigation } from '@/ui/connected/useTripNavigation';
import { showTripScreen } from '@/ui/navigation';
import { StatusScreen } from '@/ui/screens/StatusScreen';
import { ThemeProvider, useTheme } from '@/ui/theme';

/** L'accueil reste sous les écrans ouverts par lien profond (alarme lancée par une notification). */
export const unstable_settings = { anchor: 'index' };

const navigation: TripNavigation = {
  showTrip: () => showTripScreen(),
  showAlarm: () => router.push('/alarm'),
  showHome: () => router.dismissTo('/'),
};

const onRestoreError = (error: Error) => console.warn('[somnibus] reprise du trajet', error);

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

function StartupError({ error }: { error: Error }) {
  const network = error instanceof InvalidNetworkError || error.name === 'InvalidNetworkError';
  return (
    <StatusScreen
      kind="error"
      title="Somnibus ne peut pas démarrer"
      message={
        network
          ? 'Les données du réseau embarquées dans l’app sont illisibles. Réinstalle l’app ou signale le problème.'
          : 'Une erreur inattendue empêche le démarrage. Ferme puis rouvre l’app ; si ça continue, signale le problème.'
      }
      detail={error.message}
    />
  );
}

function ThemedRoot() {
  const { colors, scheme } = useTheme();

  // Fond natif de la fenêtre : pas de flash blanc entre deux écrans ni au chargement.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.bg).catch(() => undefined);
  }, [colors.bg]);

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <ServicesProvider
        create={createRuntimeServices}
        fallback={<StatusScreen kind="loading" message="Chargement du réseau…" />}
        renderError={(error) => <StartupError error={error} />}
        onRestoreError={onRestoreError}
      >
        <AppStack />
      </ServicesProvider>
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
