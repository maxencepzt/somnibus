import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { BackHandler } from 'react-native';

import { useAlarmPreview } from '@/ui/preview/useTripPreview';
import { AlarmScreen } from '@/ui/screens/AlarmScreen';

/** Alarme plein écran : pas de geste de retour (iOS) ni de bouton retour (Android). */
export default function AlarmRoute() {
  const vm = useAlarmPreview();

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, []);

  return (
    <>
      <StatusBar style="dark" />
      <AlarmScreen {...vm} onAcknowledge={() => router.dismissTo('/')} />
    </>
  );
}
