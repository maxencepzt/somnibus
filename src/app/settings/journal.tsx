import { router } from 'expo-router';

import { useJournalViewModel } from '@/ui/connected/useJournalViewModel';
import { JournalScreen } from '@/ui/screens/JournalScreen';

export default function JournalRoute() {
  const vm = useJournalViewModel();
  return <JournalScreen {...vm} onBack={() => router.back()} />;
}
