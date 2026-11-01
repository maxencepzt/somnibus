import { View } from 'react-native';

import type { AlarmOutput, AlarmSettings, SoundId, VibrationPatternId } from '@/domain/alarm/types';

import { CheckRow } from '../components/CheckRow';
import { NavRow } from '../components/NavRow';
import { PreviewRow } from '../components/PreviewRow';
import { Screen } from '../components/Screen';
import { SectionTitle } from '../components/SectionTitle';
import { Text } from '../components/Text';
import { useTheme } from '../theme';

export interface AlarmChoice<T extends string> {
  readonly id: T;
  readonly label: string;
}

export type AlarmPreviewTarget =
  | { readonly kind: 'vibration'; readonly id: VibrationPatternId }
  | { readonly kind: 'sound'; readonly id: SoundId };

export interface AlarmSettingsScreenProps {
  readonly settings: AlarmSettings;
  readonly vibrationPatterns: readonly AlarmChoice<VibrationPatternId>[];
  readonly sounds: readonly AlarmChoice<SoundId>[];
  /** Aperçu en cours de lecture. */
  readonly previewing: AlarmPreviewTarget | null;
  /** Rappel affiché sous « Tester l'alarme de secours » (volume « Alarmes et minuteurs » d'iOS…). */
  readonly safetyNetNote: string;
  readonly onChangeOutput: (output: AlarmOutput) => void;
  readonly onChangeHeadphonesOnly: (value: boolean) => void;
  readonly onSelectVibration: (id: VibrationPatternId) => void;
  readonly onSelectSound: (id: SoundId) => void;
  readonly onPreview: (target: AlarmPreviewTarget) => void;
  readonly onStopPreview: () => void;
  /** Active ou coupe l'escalade (plus fort + vibration sans réaction). */
  readonly onChangeEscalation: (enabled: boolean) => void;
  /** Absent : test indisponible (pas de module natif), la ligne est masquée. */
  readonly onTestSafetyNet?: (() => void) | undefined;
  readonly onBack: () => void;
}

const OUTPUTS: readonly { id: AlarmOutput; label: string; description: string }[] = [
  { id: 'vibration', label: 'Vibration', description: 'Silencieux.' },
  { id: 'sound', label: 'Son', description: 'Sans vibration.' },
  { id: 'soundAndVibration', label: 'Son + vibration', description: 'Le plus sûr.' },
];

/** Délai affiché quand l'escalade est coupée (valeur par défaut du domaine). */
const DEFAULT_ESCALATION_SECONDS = 30;

/** Réglages de l'alarme (wireframe 9). Chaque ▶ joue un aperçu de 3 s, séparé du choix. */
export function AlarmSettingsScreen({
  settings,
  vibrationPatterns,
  sounds,
  previewing,
  safetyNetNote,
  onChangeOutput,
  onChangeHeadphonesOnly,
  onSelectVibration,
  onSelectSound,
  onPreview,
  onStopPreview,
  onChangeEscalation,
  onTestSafetyNet,
  onBack,
}: AlarmSettingsScreenProps) {
  const { spacing } = useTheme();
  const usesSound = settings.output !== 'vibration';
  const escalation = settings.escalationDelaySeconds > 0;
  const delay = escalation ? settings.escalationDelaySeconds : DEFAULT_ESCALATION_SECONDS;

  const isPreviewing = (target: AlarmPreviewTarget) =>
    previewing !== null && previewing.kind === target.kind && previewing.id === target.id;

  const togglePreview = (target: AlarmPreviewTarget) =>
    isPreviewing(target) ? onStopPreview() : onPreview(target);

  return (
    <Screen title="Alarme" onBack={onBack}>
      <View accessibilityRole="radiogroup" accessibilityLabel="Comment te réveiller ?">
        <SectionTitle>Comment te réveiller ?</SectionTitle>
        {OUTPUTS.map((output) => (
          <PreviewRow
            key={output.id}
            label={output.label}
            description={output.description}
            selected={settings.output === output.id}
            onSelect={() => onChangeOutput(output.id)}
          />
        ))}
      </View>

      {usesSound ? (
        <CheckRow
          label="Son seulement dans les écouteurs"
          description="Sinon : vibration seule. Jamais de haut-parleur."
          checked={settings.headphonesOnly}
          onChange={onChangeHeadphonesOnly}
        />
      ) : null}

      <View accessibilityRole="radiogroup" accessibilityLabel="Vibration">
        <SectionTitle>Vibration</SectionTitle>
        {vibrationPatterns.map((pattern) => {
          const target: AlarmPreviewTarget = { kind: 'vibration', id: pattern.id };
          return (
            <PreviewRow
              key={pattern.id}
              label={pattern.label}
              selected={settings.vibrationPatternId === pattern.id}
              onSelect={() => onSelectVibration(pattern.id)}
              onPreview={() => togglePreview(target)}
              previewing={isPreviewing(target)}
              previewAccessibilityLabel={`Essayer la vibration ${pattern.label}`}
            />
          );
        })}
      </View>

      {usesSound ? (
        <View accessibilityRole="radiogroup" accessibilityLabel="Son">
          <SectionTitle>Son</SectionTitle>
          {sounds.map((sound) => {
            const target: AlarmPreviewTarget = { kind: 'sound', id: sound.id };
            return (
              <PreviewRow
                key={sound.id}
                label={sound.label}
                selected={settings.soundId === sound.id}
                onSelect={() => onSelectSound(sound.id)}
                onPreview={() => togglePreview(target)}
                previewing={isPreviewing(target)}
                previewAccessibilityLabel={`Écouter ${sound.label}`}
              />
            );
          })}
        </View>
      ) : null}

      <CheckRow
        label={`Si je ne réagis pas en ${delay} s`}
        description="Plus fort, et vibration en plus."
        checked={escalation}
        onChange={onChangeEscalation}
      />

      {onTestSafetyNet !== undefined ? (
        <View style={{ gap: spacing.xxs }}>
          <NavRow
            label="Tester l'alarme de secours"
            onPress={onTestSafetyNet}
            accessibilityHint={safetyNetNote}
          />
          <Text variant="caption" color="textMuted" style={{ paddingHorizontal: spacing.xs }}>
            {safetyNetNote}
          </Text>
        </View>
      ) : null}
    </Screen>
  );
}
