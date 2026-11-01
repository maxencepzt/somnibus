import Constants from 'expo-constants';

import { useServices } from '@/state';

import type { AboutScreenProps } from '../screens/AboutScreen';

/** « À propos » : attribution et licence du réseau chargé, version de l'app. */
export function useAboutViewModel(): Pick<AboutScreenProps, 'appVersion' | 'dataSource'> {
  const { network } = useServices();
  return {
    appVersion: Constants.expoConfig?.version ?? '—',
    dataSource: network.source,
  };
}
