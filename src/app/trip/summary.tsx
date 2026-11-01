import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { useTripSummaryPreview } from '@/ui/preview/useTripSummaryPreview';
import { PreflightSheet } from '@/ui/screens/PreflightSheet';
import { TripSummaryScreen } from '@/ui/screens/TripSummaryScreen';

export default function SummaryRoute() {
  const params = useLocalSearchParams<{
    lineId?: string;
    destinationId?: string;
    originId?: string;
  }>();
  const { summary, preflight } = useTripSummaryPreview(params);
  const [checking, setChecking] = useState(false);

  const start = () => {
    setChecking(false);
    router.replace('/trip/active');
  };

  return (
    <>
      <TripSummaryScreen
        {...summary}
        onEditOrigin={() =>
          router.push({
            pathname: '/trip/origin',
            params: { lineId: params.lineId ?? '', destinationId: summary.destinationName },
          })
        }
        onEditAlarm={() => router.push('/settings/alarm')}
        onStart={() => setChecking(true)}
        onBack={() => router.back()}
      />
      <PreflightSheet
        {...preflight}
        visible={checking}
        onProceed={start}
        onFix={() => {
          setChecking(false);
          router.push('/settings/alarm');
        }}
        onDismiss={() => setChecking(false)}
      />
    </>
  );
}
