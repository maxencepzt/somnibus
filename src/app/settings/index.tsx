import { router } from 'expo-router';

import { useSettingsPreview } from '@/ui/preview/useSettingsPreview';
import { SettingsScreen } from '@/ui/screens/SettingsScreen';

export default function SettingsRoute() {
  const vm = useSettingsPreview();
  return (
    <SettingsScreen
      {...vm}
      onOpenAlarm={() => router.push('/settings/alarm')}
      onOpenPermissions={() => router.push('/onboarding')}
      onOpenBench={() => router.push('/settings/bench')}
      onOpenAbout={() => router.push('/settings/about')}
      onBack={() => router.back()}
    />
  );
}
