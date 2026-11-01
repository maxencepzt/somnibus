import { router } from 'expo-router';

import { useAlarmSettingsPreview } from '@/ui/preview/useSettingsPreview';
import { AlarmSettingsScreen } from '@/ui/screens/AlarmSettingsScreen';

export default function AlarmSettingsRoute() {
  const vm = useAlarmSettingsPreview();
  return (
    <AlarmSettingsScreen {...vm} onTestSafetyNet={() => undefined} onBack={() => router.back()} />
  );
}
