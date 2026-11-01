import { router, useLocalSearchParams } from 'expo-router';

import { useStationPickerPreview } from '@/ui/preview/usePickerPreview';
import { DestinationPickerScreen } from '@/ui/screens/DestinationPickerScreen';

export default function OriginRoute() {
  const { lineId, destinationId } = useLocalSearchParams<{
    lineId?: string;
    destinationId?: string;
  }>();
  const vm = useStationPickerPreview(lineId);
  return (
    <DestinationPickerScreen
      {...vm}
      purpose="origin"
      onSelectStation={(originId) =>
        router.dismissTo({
          pathname: '/trip/summary',
          params: { lineId: vm.line.id, destinationId: destinationId ?? '', originId },
        })
      }
      onBack={() => router.back()}
    />
  );
}
