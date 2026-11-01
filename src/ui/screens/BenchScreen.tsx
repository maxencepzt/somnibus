import { Pressable, View } from 'react-native';

import { Banner } from '../components/Banner';
import { NavRow } from '../components/NavRow';
import { Screen } from '../components/Screen';
import { SectionTitle } from '../components/SectionTitle';
import { SegmentedControl } from '../components/SegmentedControl';
import { Text } from '../components/Text';
import { useTheme } from '../theme';

export interface BenchTest {
  readonly id: string;
  /** « Vibration · Core Haptics ». */
  readonly label: string;
}

export type BenchDelay = 5 | 10 | 30;

export interface BenchScreenProps {
  readonly tests: readonly BenchTest[];
  readonly delaySeconds: BenchDelay;
  /** Test programmé, avec le compte à rebours. */
  readonly pending: { readonly label: string; readonly secondsLeft: number } | null;
  readonly onChangeDelay: (delay: BenchDelay) => void;
  readonly onRunTest: (id: string) => void;
  readonly onCancelPending: () => void;
  readonly onOpenSimulatedTrip: () => void;
  readonly onOpenJournal: () => void;
  readonly onBack: () => void;
}

const DELAYS: readonly BenchDelay[] = [5, 10, 30];

/** Banc d'essai (wireframe 11) : lancer un test, verrouiller, mettre le téléphone en poche. */
export function BenchScreen({
  tests,
  delaySeconds,
  pending,
  onChangeDelay,
  onRunTest,
  onCancelPending,
  onOpenSimulatedTrip,
  onOpenJournal,
  onBack,
}: BenchScreenProps) {
  const theme = useTheme();
  const { colors, spacing } = theme;

  return (
    <Screen title="Banc d'essai" onBack={onBack}>
      <Text color="textMuted">Lance un test, verrouille, mets le téléphone en poche.</Text>

      {pending !== null ? (
        <Banner
          tone="info"
          title={`${pending.label} dans ${pending.secondsLeft} s`}
          actionLabel="Annuler"
          onAction={onCancelPending}
        />
      ) : null}

      <View style={{ gap: spacing.xs }}>
        <Text variant="bodyStrong">Départ dans</Text>
        <SegmentedControl
          accessibilityLabel="Délai avant le test"
          value={delaySeconds}
          onChange={onChangeDelay}
          options={DELAYS.map((d) => ({
            value: d,
            label: `${d} s`,
            accessibilityLabel: `${d} secondes`,
          }))}
        />
      </View>

      <View>
        <SectionTitle>Tests</SectionTitle>
        {tests.map((test) => (
          <Pressable
            key={test.id}
            accessibilityRole="button"
            accessibilityLabel={`Lancer : ${test.label}`}
            accessibilityHint={`Démarre dans ${delaySeconds} secondes.`}
            onPress={() => onRunTest(test.id)}
            style={({ pressed }) => ({
              minHeight: theme.touch.row,
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.sm,
              paddingHorizontal: spacing.xs,
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
              backgroundColor: pressed ? colors.surfaceRaised : 'transparent',
            })}
          >
            <Text style={{ flex: 1 }}>{test.label}</Text>
            <Text variant="headline" color="accentText" maxFontSizeMultiplier={1.2}>
              ▶
            </Text>
          </Pressable>
        ))}
      </View>

      <View>
        <NavRow label="Trajet simulé (métro 1)" onPress={onOpenSimulatedTrip} />
        <NavRow label="Journal des trajets" onPress={onOpenJournal} />
      </View>
    </Screen>
  );
}
