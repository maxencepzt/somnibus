import { router } from 'expo-router';

import { useBenchViewModel } from '@/ui/connected/useBenchViewModel';
import { BenchScreen } from '@/ui/screens/BenchScreen';

export default function BenchRoute() {
  const vm = useBenchViewModel();
  return (
    <BenchScreen
      {...vm}
      onOpenJournal={() => router.push('/settings/journal')}
      onBack={() => router.back()}
    />
  );
}
