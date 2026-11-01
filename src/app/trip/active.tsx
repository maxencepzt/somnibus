import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { BackHandler } from 'react-native';

import { useTripInProgressViewModel } from '@/ui/connected/useActiveTripViewModels';
import { StatusScreen } from '@/ui/screens/StatusScreen';
import { TripInProgressScreen } from '@/ui/screens/TripInProgressScreen';

/** Trajet en cours : pas de retour arrière, seul « Arrêter le trajet » (maintenu) en sort. */
export default function ActiveTripRoute() {
  const { notice } = useLocalSearchParams<{ notice?: string }>();
  const vm = useTripInProgressViewModel({ startNotice: notice ?? null });

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, []);

  if (vm.status === 'inactive') {
    return (
      <StatusScreen
        kind="info"
        title="Aucun trajet en cours"
        actionLabel="Accueil"
        onAction={() => router.dismissTo('/')}
      />
    );
  }
  return <TripInProgressScreen {...vm.props} />;
}
