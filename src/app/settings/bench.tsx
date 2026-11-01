import { router } from 'expo-router';

import { useBenchPreview } from '@/ui/preview/useSettingsPreview';
import { BenchScreen } from '@/ui/screens/BenchScreen';

export default function BenchRoute() {
  // Aperçu : chaque test ouvre l'écran d'alarme à la fin du compte à rebours.
  const vm = useBenchPreview(() => router.push('/alarm'));
  return (
    <BenchScreen
      {...vm}
      onOpenSimulatedTrip={() => router.push('/trip/active')}
      onOpenJournal={() => undefined}
      onBack={() => router.back()}
    />
  );
}
