import { router } from 'expo-router';
import { Linking } from 'react-native';

import { useOnboardingPreview } from '@/ui/preview/useSettingsPreview';
import { OnboardingScreen } from '@/ui/screens/OnboardingScreen';

export default function OnboardingRoute() {
  const vm = useOnboardingPreview(() => router.dismissTo('/'));
  return (
    <OnboardingScreen
      {...vm}
      onOpenSettings={() => {
        Linking.openSettings().catch(() => undefined);
        vm.onOpenSettings();
      }}
    />
  );
}
