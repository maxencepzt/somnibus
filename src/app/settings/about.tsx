import { router } from 'expo-router';
import { Linking } from 'react-native';

import { useAboutViewModel } from '@/ui/connected/useAboutViewModel';
import { AboutScreen } from '@/ui/screens/AboutScreen';

export default function AboutRoute() {
  const vm = useAboutViewModel();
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
