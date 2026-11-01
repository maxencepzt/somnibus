import { View } from 'react-native';

import type { WakeStopsBefore } from '@/domain/planning/types';

import { CheckRow } from '../components/CheckRow';
import { LineBadge, type LineBadgeLine } from '../components/LineBadge';
import { LinkButton } from '../components/LinkButton';
import { NavRow } from '../components/NavRow';
import { PrimaryButton } from '../components/PrimaryButton';
import { Screen } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { Text } from '../components/Text';
import { useTheme } from '../theme';

export interface WakeOption {
  readonly value: WakeStopsBefore;
  /** Station où sonnera l'alarme avec ce réglage. */
  readonly stationName: string;
  /** false si le trajet est trop court pour ce réglage. */
  readonly available: boolean;
}

export interface TripSummaryScreenProps {
  readonly line: LineBadgeLine;
  readonly originName: string;
  /** Départ déduit de la position (affiché « (position) »). */
  readonly originFromPosition: boolean;
  readonly destinationName: string;
  readonly wakeOptions: readonly WakeOption[];
  readonly wakeStopsBefore: WakeStopsBefore;
  /** Rappel du mode d'alarme : « vibration + écouteurs ». */
  readonly alarmSummary: string;
  readonly saveAsFavorite: boolean;
  /** Masque la case quand le trajet est déjà un favori. */
  readonly canSaveAsFavorite?: boolean | undefined;
  /** Erreur de planification à montrer (ex. départ trop loin). */
  readonly error?: string | null | undefined;
  /** Message après un départ refusé (sans bloquer le bouton : on peut réessayer). */
  readonly notice?: string | null | undefined;
  /** Départ en cours (contrôles, position) : bouton inactif. */
  readonly starting?: boolean | undefined;
  readonly onChangeWakeStops: (value: WakeStopsBefore) => void;
  readonly onChangeSaveAsFavorite: (value: boolean) => void;
  readonly onEditOrigin: () => void;
  readonly onEditAlarm: () => void;
  readonly onStart: () => void;
  readonly onBack: () => void;
}

export function stopsBeforeLabel(n: number): string {
  return `${n} arrêt${n > 1 ? 's' : ''} avant`;
}

/** Récapitulatif avant départ (wireframe 4). */
export function TripSummaryScreen({
  line,
  originName,
  originFromPosition,
  destinationName,
  wakeOptions,
  wakeStopsBefore,
  alarmSummary,
  saveAsFavorite,
  canSaveAsFavorite = true,
  error,
  notice,
  starting = false,
  onChangeWakeStops,
  onChangeSaveAsFavorite,
  onEditOrigin,
  onEditAlarm,
  onStart,
  onBack,
}: TripSummaryScreenProps) {
  const theme = useTheme();
  const { spacing } = theme;
  const wake = wakeOptions.find((o) => o.value === wakeStopsBefore);
  const blocked = error !== undefined && error !== null;

  return (
    <Screen
      onBack={onBack}
      footer={
        <PrimaryButton
          label="Me réveiller"
          accessibilityHint={
            wake !== undefined
              ? `Lance le trajet. Réveil à ${wake.stationName}.`
              : 'Lance le trajet.'
          }
          disabled={blocked}
          busy={starting}
          onPress={onStart}
        />
      }
    >
      <View
        style={{
          flexDirection: theme.largeText ? 'column' : 'row',
          gap: spacing.md,
          alignItems: 'flex-start',
        }}
      >
        <LineBadge line={line} size="lg" />
        <View style={{ flex: theme.largeText ? undefined : 1, gap: spacing.xxs }}>
          <Text variant="title" accessibilityRole="header">
            {`${originName} → ${destinationName}`}
          </Text>
          <Text color="textMuted">
            {`Départ : ${originName}${originFromPosition ? ' (position)' : ''}`}
          </Text>
          <LinkButton
            align="start"
            label="Modifier le départ ›"
            accessibilityLabel="Modifier le départ"
            onPress={onEditOrigin}
            style={{ marginLeft: -spacing.sm }}
          />
        </View>
      </View>

      <View
        accessible
        accessibilityLabel={wake !== undefined ? `Réveil à ${wake.stationName}` : undefined}
        accessibilityLiveRegion="polite"
        style={{ gap: spacing.xxs }}
      >
        <Text color="textMuted">Réveil à</Text>
        <Text variant="title">{wake?.stationName ?? '—'}</Text>
      </View>

      <View style={{ gap: spacing.xs }}>
        <Text variant="bodyStrong">Prévenir</Text>
        <SegmentedControl
          accessibilityLabel="Prévenir combien d'arrêts avant"
          value={wakeStopsBefore}
          onChange={onChangeWakeStops}
          options={wakeOptions.map((option) => ({
            value: option.value,
            label: String(option.value),
            accessibilityLabel: `${stopsBeforeLabel(option.value)}, à ${option.stationName}`,
            disabled: !option.available,
          }))}
        />
        <Text color="textMuted">{wakeStopsBefore > 1 ? 'arrêts avant' : 'arrêt avant'}</Text>
      </View>

      <NavRow
        label="Alarme"
        value={alarmSummary}
        onPress={onEditAlarm}
        accessibilityHint="Ouvre les réglages de l'alarme."
      />

      {canSaveAsFavorite ? (
        <CheckRow
          label="Enregistrer en favori"
          checked={saveAsFavorite}
          onChange={onChangeSaveAsFavorite}
        />
      ) : null}

      {blocked ? (
        <Text variant="bodyStrong" color="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : notice !== undefined && notice !== null ? (
        <Text variant="bodyStrong" color="danger" accessibilityRole="alert">
          {notice}
        </Text>
      ) : null}
    </Screen>
  );
}
