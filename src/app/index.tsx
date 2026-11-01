import { router } from 'expo-router';

import { useHomePreview } from '@/ui/preview/useHomePreview';
import { HomeScreen } from '@/ui/screens/HomeScreen';

export default function HomeRoute() {
  const vm = useHomePreview();
  return (
    <HomeScreen
      {...vm}
      onStartFavorite={() => router.push('/trip/active')}
      onNewTrip={() => router.push('/trip/line')}
      onOpenSettings={() => router.push('/settings')}
      onFixPermission={() => router.push('/onboarding')}
    />
  );
}
