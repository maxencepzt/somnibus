import { router } from 'expo-router';

import { useAlarmSettings } from '@/state';
import { alarmSummaryOf } from '@/ui/connected/format';
import { SettingsScreen } from '@/ui/screens/SettingsScreen';

export default function SettingsRoute() {
  const [settings] = useAlarmSettings();
  return (
    <SettingsScreen
      alarmSummary={alarmSummaryOf(settings)}
      onOpenAlarm={() => router.push('/settings/alarm')}
      onOpenPermissions={() => router.push('/onboarding')}
      onOpenBench={() => router.push('/settings/bench')}
      onOpenAbout={() => router.push('/settings/about')}
      onBack={() => router.back()}
    />
  );
}
