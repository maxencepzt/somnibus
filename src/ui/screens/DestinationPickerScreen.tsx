import { useMemo, useState } from 'react';
import { TextInput, View } from 'react-native';

import { LineBadge } from '../components/LineBadge';
import { Screen } from '../components/Screen';
import { StationRow } from '../components/StationRow';
import { Text } from '../components/Text';
import { useTheme } from '../theme';
import type { PickerLine } from './LinePickerScreen';
import { stationMatches } from './lineSearch';

export interface PickerStation {
  readonly id: string;
  readonly name: string;
  /** Station la plus proche de la position. */
  readonly isHere?: boolean | undefined;
  /** Mention complémentaire (« départ »). */
  readonly note?: string | undefined;
}

export interface DestinationPickerScreenProps {
  readonly line: PickerLine;
  /** Dans l'ordre de la ligne. */
  readonly stations: readonly PickerStation[];
  readonly onSelectStation: (stationId: string) => void;
  readonly onBack: () => void;
  /**
   * `destination` (par défaut) : « Où descends-tu ? ». `origin` : même écran pour modifier le
   * départ depuis le récapitulatif.
   */
  readonly purpose?: 'destination' | 'origin' | undefined;
}

/** Destination (wireframe 3) : stations dans l'ordre de la ligne, la plus proche marquée « ici ». */
export function DestinationPickerScreen({
  line,
  stations,
  onSelectStation,
  onBack,
  purpose = 'destination',
}: DestinationPickerScreenProps) {
  const theme = useTheme();
  const { colors, spacing } = theme;
  const [query, setQuery] = useState('');
  const visible = useMemo(
    () => stations.filter((s) => stationMatches(s.name, query)),
    [stations, query],
  );
  const origin = purpose === 'origin';

  return (
    <Screen
      title={origin ? "D'où pars-tu ?" : 'Où descends-tu ?'}
      titleAccessory={<LineBadge line={line} size="md" />}
      onBack={onBack}
    >
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Station"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="Rechercher une station"
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType="search"
        style={{
          minHeight: theme.touch.min,
          paddingHorizontal: spacing.md,
          borderRadius: theme.radii.md,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          color: colors.text,
          fontSize: theme.typography.body.fontSize,
        }}
      />
      <View>
        {visible.map((station) => (
          <StationRow
            key={station.id}
            name={station.name}
            isHere={station.isHere}
            note={station.note}
            onPress={() => onSelectStation(station.id)}
            accessibilityHint={origin ? 'Choisir comme départ.' : 'Choisir comme destination.'}
          />
        ))}
        {visible.length === 0 ? (
          <Text color="textMuted" accessibilityLiveRegion="polite">
            {`Aucune station pour « ${query.trim()} ».`}
          </Text>
        ) : null}
      </View>
    </Screen>
  );
}
