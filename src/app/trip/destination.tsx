import { router, useLocalSearchParams } from 'expo-router';

import { useStationPickerPreview } from '@/ui/preview/usePickerPreview';
import { DestinationPickerScreen } from '@/ui/screens/DestinationPickerScreen';

export default function DestinationRoute() {
  const { lineId } = useLocalSearchParams<{ lineId?: string }>();
  const vm = useStationPickerPreview(lineId);
  return (
    <DestinationPickerScreen
      {...vm}
      onSelectStation={(destinationId) =>
        router.push({
          pathname: '/trip/summary',
          params: { lineId: vm.line.id, destinationId },
        })
      }
      onBack={() => router.back()}
    />
  );
}
