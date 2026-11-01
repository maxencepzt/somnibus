import { View } from 'react-native';

import { NavRow } from '../components/NavRow';
import { Screen } from '../components/Screen';

export interface SettingsScreenProps {
  /** Résumé du réglage d'alarme : « Son + vibration, écouteurs seulement ». */
  readonly alarmSummary: string;
  readonly onOpenAlarm: () => void;
  readonly onOpenPermissions: () => void;
  readonly onOpenBench: () => void;
  readonly onOpenAbout: () => void;
  readonly onBack: () => void;
}

/** Menu des réglages (accès depuis ⚙︎ sur l'accueil). */
export function SettingsScreen({
  alarmSummary,
  onOpenAlarm,
  onOpenPermissions,
  onOpenBench,
  onOpenAbout,
  onBack,
}: SettingsScreenProps) {
  return (
    <Screen title="Réglages" onBack={onBack}>
      <View>
        <NavRow label="Alarme" value={alarmSummary} onPress={onOpenAlarm} />
        <NavRow label="Autorisations" onPress={onOpenPermissions} />
        <NavRow
          label="Banc d'essai"
          value="Développeur"
          onPress={onOpenBench}
          accessibilityHint="Tests de vibration et d'alarme sur l'appareil."
        />
        <NavRow label="À propos" onPress={onOpenAbout} />
      </View>
    </Screen>
  );
}
