import { router } from 'expo-router';

import { useAlarmSettingsViewModel } from '@/ui/connected/useAlarmSettingsViewModel';
import { AlarmSettingsScreen } from '@/ui/screens/AlarmSettingsScreen';

export default function AlarmSettingsRoute() {
  const vm = useAlarmSettingsViewModel();
  return <AlarmSettingsScreen {...vm} onBack={() => router.back()} />;
}
