import { router, useLocalSearchParams } from 'expo-router';

import { useStationPickerViewModel } from '@/ui/connected/usePickers';
import { DestinationPickerScreen } from '@/ui/screens/DestinationPickerScreen';
import { StatusScreen } from '@/ui/screens/StatusScreen';

export default function OriginRoute() {
  const { lineId, destinationId } = useLocalSearchParams<{
    lineId?: string;
    destinationId?: string;
  }>();
  const vm = useStationPickerViewModel(lineId);
  if (vm === null || destinationId === undefined) {
    return <StatusScreen kind="error" title="Ligne introuvable" onBack={() => router.back()} />;
  }
  return (
    <DestinationPickerScreen
      {...vm}
      stations={vm.stations.filter((s) => s.id !== destinationId)}
      purpose="origin"
      onSelectStation={(originId) =>
        router.dismissTo({
          pathname: '/trip/summary',
          params: { lineId: vm.line.id, destinationId, originId },
        })
      }
      onBack={() => router.back()}
    />
  );
}
