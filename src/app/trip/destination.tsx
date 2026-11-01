import { router, useLocalSearchParams } from 'expo-router';

import { useStationPickerViewModel } from '@/ui/connected/usePickers';
import { DestinationPickerScreen } from '@/ui/screens/DestinationPickerScreen';
import { StatusScreen } from '@/ui/screens/StatusScreen';

export default function DestinationRoute() {
  const { lineId } = useLocalSearchParams<{ lineId?: string }>();
  const vm = useStationPickerViewModel(lineId);
  if (vm === null) {
    return <StatusScreen kind="error" title="Ligne introuvable" onBack={() => router.back()} />;
  }
  return (
    <DestinationPickerScreen
      {...vm}
      onSelectStation={(destinationId) =>
        router.push({ pathname: '/trip/summary', params: { lineId: vm.line.id, destinationId } })
      }
      onBack={() => router.back()}
    />
  );
}
