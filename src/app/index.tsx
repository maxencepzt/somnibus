import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Alert } from 'react-native';

import { usePreferences } from '@/state';
import { useHomeViewModel } from '@/ui/connected/useHomeViewModel';
import { showTripScreen } from '@/ui/navigation';
import { HomeScreen } from '@/ui/screens/HomeScreen';
import { PreflightSheet } from '@/ui/screens/PreflightSheet';

function Home() {
  const { launcher, refreshPermissions, removeFavorite, favoriteName, ...vm } = useHomeViewModel({
    onOpenAlarmSettings: () => router.push('/settings/alarm'),
    onTripStarted: ({ notice }) => showTripScreen(notice),
  });

  useFocusEffect(
    useCallback(() => {
      void refreshPermissions();
    }, [refreshPermissions]),
  );

  return (
    <>
      <HomeScreen
        {...vm}
        onFavoriteOptions={(id) =>
          Alert.alert(favoriteName(id), undefined, [
            { text: 'Supprimer', style: 'destructive', onPress: () => removeFavorite(id) },
            { text: 'Annuler', style: 'cancel' },
          ])
        }
        onNewTrip={() => router.push('/trip/line')}
        onOpenSettings={() => router.push('/settings')}
      />
      <PreflightSheet {...launcher.sheet} />
    </>
  );
}

export default function HomeRoute() {
  const preferences = usePreferences();
  if (!preferences.isOnboardingDone()) return <Redirect href="/onboarding" />;
  return <Home />;
}
