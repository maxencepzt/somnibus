import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { BackHandler } from 'react-native';

import { useAlarmViewModel } from '@/ui/connected/useActiveTripViewModels';
import { AlarmScreen } from '@/ui/screens/AlarmScreen';
import { StatusScreen } from '@/ui/screens/StatusScreen';

/**
 * Alarme plein écran : pas de geste de retour (iOS) ni de bouton retour (Android).
 * « Je suis réveillé » acquitte ; l'observateur global remet à zéro et revient à l'accueil.
 */
export default function AlarmRoute() {
  const vm = useAlarmViewModel();

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, []);

  if (vm.status === 'inactive') {
    return (
      <StatusScreen
        kind="info"
        title="Pas d’alarme en cours"
        actionLabel="Accueil"
        onAction={() => router.dismissTo('/')}
      />
    );
  }
  return (
    <>
      <StatusBar style="dark" />
      <AlarmScreen {...vm.props} />
    </>
  );
}
