import { Pressable, View } from 'react-native';

import { Banner } from '../components/Banner';
import { CheckRow } from '../components/CheckRow';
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

export interface BenchPending {
  readonly label: string;
  /** Secondes avant le début du test (0 quand il joue). */
  readonly secondsLeft: number;
  /** Le test joue (après le compte à rebours). */
  readonly running?: boolean | undefined;
}

export interface BenchScreenProps {
  readonly tests: readonly BenchTest[];
  readonly delaySeconds: BenchDelay;
  /** Test programmé ou en cours. */
  readonly pending: BenchPending | null;
  /** Les tests natifs sont indisponibles : explication à la place de la liste. */
  readonly unavailableMessage?: string | null | undefined;
  /** Message d'erreur du dernier test. */
  readonly error?: string | null | undefined;
  /** Positions fictives au prochain trajet. */
  readonly simulatedTrip: boolean;
  readonly onChangeSimulatedTrip: (enabled: boolean) => void;
  readonly onChangeDelay: (delay: BenchDelay) => void;
  readonly onRunTest: (id: string) => void;
  readonly onCancelPending: () => void;
  readonly onOpenJournal: () => void;
  readonly onBack: () => void;
}

const DELAYS: readonly BenchDelay[] = [5, 10, 30];

/** Banc d'essai (wireframe 11) : lancer un test, verrouiller, mettre le téléphone en poche. */
export function BenchScreen({
  tests,
  delaySeconds,
  pending,
  unavailableMessage,
  error,
  simulatedTrip,
  onChangeSimulatedTrip,
  onChangeDelay,
  onRunTest,
  onCancelPending,
  onOpenJournal,
  onBack,
}: BenchScreenProps) {
  const theme = useTheme();
  const { colors, spacing } = theme;
  const available = unavailableMessage === undefined || unavailableMessage === null;

  return (
    <Screen title="Banc d'essai" onBack={onBack}>
      {available ? (
        <Text color="textMuted">Lance un test, verrouille, mets le téléphone en poche.</Text>
      ) : (
        <Banner tone="info" title="Tests natifs indisponibles" message={unavailableMessage} />
      )}

      {pending !== null ? (
        <Banner
          tone="info"
          title={
            pending.running === true
              ? `${pending.label} en cours`
              : `${pending.label} dans ${pending.secondsLeft} s`
          }
          actionLabel={pending.running === true ? 'Arrêter' : 'Annuler'}
          onAction={onCancelPending}
        />
      ) : null}

      {error !== undefined && error !== null ? <Banner title={error} /> : null}

      {available ? (
        <>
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
        </>
      ) : null}

      <View>
        <CheckRow
          label="Trajet simulé"
          description="Au prochain trajet, positions fictives le long de la ligne."
          checked={simulatedTrip}
          onChange={onChangeSimulatedTrip}
        />
        <NavRow label="Journal des trajets" onPress={onOpenJournal} />
      </View>
    </Screen>
  );
}
