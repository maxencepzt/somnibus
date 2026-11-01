import { router } from 'expo-router';

import { useLinePickerPreview } from '@/ui/preview/usePickerPreview';
import { LinePickerScreen } from '@/ui/screens/LinePickerScreen';

export default function LineRoute() {
  const vm = useLinePickerPreview();
  return (
    <LinePickerScreen
      {...vm}
      onSelectLine={(lineId) => router.push({ pathname: '/trip/destination', params: { lineId } })}
      onBack={() => router.back()}
    />
  );
}
