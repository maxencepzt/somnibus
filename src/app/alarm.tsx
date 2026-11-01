import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { BackHandler } from 'react-native';

import { useAlarmViewModel } from '@/ui/connected/useActiveTripViewModels';
import { AlarmBackdrop, AlarmScreen } from '@/ui/screens/AlarmScreen';
import { StatusScreen } from '@/ui/screens/StatusScreen';

/**
 * Alarme plein écran : pas de geste de retour (iOS) ni de bouton retour (Android).
 * « Je suis réveillé » acquitte ; l'observateur global remet à zéro et revient à l'accueil.
 * Pendant ce temps, le fond d'alarme reste affiché.
 */
export default function AlarmRoute() {
  const vm = useAlarmViewModel();
  const [seenAlarm, setSeenAlarm] = useState(false);
  if (vm.status !== 'inactive' && !seenAlarm) setSeenAlarm(true);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, []);

  if (vm.status === 'alarming') {
    return (
      <>
        <StatusBar style="dark" />
        <AlarmScreen {...vm.props} />
      </>
    );
  }
  if (vm.status === 'ending' || seenAlarm) {
    return (
      <>
        <StatusBar style="dark" />
        <AlarmBackdrop />
      </>
    );
  }
  return (
    <StatusScreen
      kind="info"
      title="Pas d’alarme en cours"
      actionLabel="Accueil"
      onAction={() => router.dismissTo('/')}
    />
  );
}
