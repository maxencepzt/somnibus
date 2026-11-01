import { router } from 'expo-router';
import { Linking } from 'react-native';

import { useAboutPreview } from '@/ui/preview/useSettingsPreview';
import { AboutScreen } from '@/ui/screens/AboutScreen';

export default function AboutRoute() {
  const vm = useAboutPreview();
  return (
    <AboutScreen
      {...vm}
      onOpenUrl={(url) => {
        Linking.openURL(url).catch(() => undefined);
      }}
      onBack={() => router.back()}
    />
  );
}
