import { router } from 'expo-router';

import { useLinePickerViewModel } from '@/ui/connected/usePickers';
import { LinePickerScreen } from '@/ui/screens/LinePickerScreen';

export default function LineRoute() {
  const vm = useLinePickerViewModel();
  return (
    <LinePickerScreen
      {...vm}
      onSelectLine={(lineId) => router.push({ pathname: '/trip/destination', params: { lineId } })}
      onBack={() => router.back()}
    />
  );
}
