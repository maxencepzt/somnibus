import { router } from 'expo-router';
import { useCallback } from 'react';

import { usePreferences } from '@/state';
import { useOnboardingViewModel } from '@/ui/connected/useOnboardingViewModel';
import { OnboardingScreen } from '@/ui/screens/OnboardingScreen';
import { StatusScreen } from '@/ui/screens/StatusScreen';

export default function OnboardingRoute() {
  const preferences = usePreferences();
  const onDone = useCallback(() => {
    preferences.setOnboardingDone();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [preferences]);
  const vm = useOnboardingViewModel(onDone);

  if (vm.status !== 'step') return <StatusScreen kind="loading" />;
  return <OnboardingScreen {...vm.props} />;
}
