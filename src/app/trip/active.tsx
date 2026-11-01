import { router } from 'expo-router';

import { useTripInProgressPreview } from '@/ui/preview/useTripPreview';
import { TripInProgressScreen } from '@/ui/screens/TripInProgressScreen';

export default function ActiveTripRoute() {
  const vm = useTripInProgressPreview();
  return <TripInProgressScreen {...vm} onStop={() => router.dismissTo('/')} />;
}
