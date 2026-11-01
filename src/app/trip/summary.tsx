import { router, useLocalSearchParams } from 'expo-router';

import { useTripSummaryViewModel } from '@/ui/connected/useTripSummaryViewModel';
import { showTripScreen } from '@/ui/navigation';
import { PreflightSheet } from '@/ui/screens/PreflightSheet';
import { StatusScreen } from '@/ui/screens/StatusScreen';
import { TripSummaryScreen } from '@/ui/screens/TripSummaryScreen';

export default function SummaryRoute() {
  const params = useLocalSearchParams<{
    lineId?: string;
    destinationId?: string;
    originId?: string;
  }>();
  const vm = useTripSummaryViewModel(params, {
    onOpenAlarmSettings: () => router.push('/settings/alarm'),
    onTripStarted: ({ notice }) => showTripScreen(notice),
  });

  if (vm.status === 'loading') {
    return (
      <StatusScreen
        kind="loading"
        message="Recherche de ta position…"
        onBack={() => router.back()}
      />
    );
  }
  if (vm.status === 'unknownLine') {
    return <StatusScreen kind="error" title="Trajet introuvable" onBack={() => router.back()} />;
  }
  const { summary, launcher } = vm;
  return (
    <>
      <TripSummaryScreen
        {...summary}
        notice={launcher.message}
        onEditOrigin={() =>
          router.push({
            pathname: '/trip/origin',
            params: { lineId: params.lineId ?? '', destinationId: params.destinationId ?? '' },
          })
        }
        onEditAlarm={() => router.push('/settings/alarm')}
        onBack={() => router.back()}
      />
      <PreflightSheet {...launcher.sheet} />
    </>
  );
}
