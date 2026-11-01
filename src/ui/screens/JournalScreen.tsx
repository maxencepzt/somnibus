import { View } from 'react-native';

import { LinkButton } from '../components/LinkButton';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { useTheme } from '../theme';

export interface JournalTripView {
  readonly id: string;
  /** « 2 nov. 08:12 ». */
  readonly dateLabel: string;
  /** « 1 Nation → La Défense, réveil à Esplanade de la Défense ». */
  readonly summary: string;
  /** « 124 entrées, réveillé ». */
  readonly detail: string;
}

export interface JournalScreenProps {
  readonly trips: readonly JournalTripView[];
  /** Trajet en cours d'export. */
  readonly exportingId: string | null;
  readonly error?: string | null | undefined;
  readonly onExport: (tripId: string) => void;
  readonly onBack: () => void;
}

/** Journal des trajets : chaque trajet s'exporte en JSON par la feuille de partage. */
export function JournalScreen({ trips, exportingId, error, onExport, onBack }: JournalScreenProps) {
  const { colors, spacing, radii } = useTheme();
  return (
    <Screen title="Journal des trajets" onBack={onBack}>
      <Text color="textMuted">
        Positions, précision et événements de chaque trajet, pour régler les seuils.
      </Text>
      {error !== undefined && error !== null ? (
        <Text variant="bodyStrong" color="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {trips.length === 0 ? <Text>Aucun trajet enregistré.</Text> : null}
      {trips.map((trip) => (
        <View
          key={trip.id}
          style={{
            gap: spacing.xxs,
            padding: spacing.md,
            borderRadius: radii.md,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
          }}
        >
          <Text variant="bodyStrong">{trip.dateLabel}</Text>
          <Text>{trip.summary}</Text>
          <Text variant="caption" color="textMuted">
            {trip.detail}
          </Text>
          <LinkButton
            align="start"
            label={exportingId === trip.id ? 'Export…' : 'Partager en JSON'}
            accessibilityLabel={`Partager le trajet du ${trip.dateLabel}`}
            onPress={() => onExport(trip.id)}
            style={{ marginLeft: -spacing.sm }}
          />
        </View>
      ))}
    </Screen>
  );
}
