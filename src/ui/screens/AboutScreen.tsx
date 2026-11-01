import { View } from 'react-native';

import type { NetworkSource } from '@/domain/network/types';

import { LinkButton } from '../components/LinkButton';
import { Screen } from '../components/Screen';
import { SectionTitle } from '../components/SectionTitle';
import { Text } from '../components/Text';
import { useTheme } from '../theme';

export interface AboutScreenProps {
  readonly appVersion: string;
  /** Source des données transport, telle que décrite par le réseau chargé. */
  readonly dataSource: Pick<NetworkSource, 'attribution' | 'license' | 'licenseUrl' | 'url'>;
  readonly onOpenUrl: (url: string) => void;
  readonly onBack: () => void;
}

/** À propos : attribution des données (exigée par la licence) et version. */
export function AboutScreen({ appVersion, dataSource, onOpenUrl, onBack }: AboutScreenProps) {
  const { spacing } = useTheme();
  return (
    <Screen title="À propos" onBack={onBack}>
      <Text>Somnibus te réveille avant ton arrêt, même sous terre.</Text>

      <View style={{ gap: spacing.xs }}>
        <SectionTitle>Données</SectionTitle>
        <Text>{dataSource.attribution}</Text>
        <LinkButton
          align="start"
          label={`Licence : ${dataSource.license}`}
          accessibilityHint="Ouvre le texte de la licence dans le navigateur."
          onPress={() => onOpenUrl(dataSource.licenseUrl)}
        />
        <LinkButton
          align="start"
          label="Source des données"
          accessibilityHint="Ouvre la page du jeu de données dans le navigateur."
          onPress={() => onOpenUrl(dataSource.url)}
        />
      </View>

      <Text variant="caption" color="textMuted">{`Version ${appVersion}`}</Text>
    </Screen>
  );
}
