import { View } from 'react-native';

import { useTheme, type Theme } from '../theme';
import { Text } from './Text';

export type TimelineStopState = 'passed' | 'current' | 'upcoming';
export type TimelineStopRole = 'origin' | 'wake' | 'destination';

export interface TimelineStop {
  readonly id: string;
  readonly name: string;
  readonly state: TimelineStopState;
  readonly role?: TimelineStopRole | undefined;
}

export interface StopTimelineProps {
  readonly stops: readonly TimelineStop[];
}

const ROLE_TAG: Record<TimelineStopRole, string> = {
  origin: 'départ',
  wake: 'réveil',
  destination: 'descente',
};

function tagsOf(stop: TimelineStop): string[] {
  const tags: string[] = [];
  if (stop.state === 'current') tags.push('tu es ici');
  if (stop.role !== undefined) tags.push(ROLE_TAG[stop.role]);
  return tags;
}

export function stopAccessibilityLabel(stop: TimelineStop): string {
  const parts = [stop.name, ...tagsOf(stop)];
  if (stop.state === 'passed') parts.push('déjà passée');
  return parts.join(', ');
}

function Marker({ stop, theme }: { stop: TimelineStop; theme: Theme }) {
  const { colors } = theme;
  const size = stop.state === 'current' || stop.role === 'wake' ? 20 : 14;
  const filled = stop.state !== 'upcoming' || stop.role === 'wake';
  const color = stop.role === 'wake' || stop.state === 'current' ? colors.accent : colors.textMuted;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: stop.role === 'wake' ? 4 : size / 2,
        borderWidth: stop.role === 'destination' ? 4 : 2,
        borderColor: color,
        backgroundColor: filled ? color : colors.bg,
      }}
    />
  );
}

/**
 * Frise des arrêts du trajet. La position, l'arrêt de réveil et la descente sont dits en texte
 * (« tu es ici », « réveil », « descente ») : les pastilles ne font que les doubler.
 */
export function StopTimeline({ stops }: StopTimelineProps) {
  const theme = useTheme();
  const { spacing, colors } = theme;

  return (
    <View accessibilityRole="list">
      {stops.map((stop, index) => {
        const tags = tagsOf(stop);
        const strong = stop.state === 'current' || stop.role !== undefined;
        return (
          <View
            key={stop.id}
            accessible
            accessibilityLabel={stopAccessibilityLabel(stop)}
            style={{ flexDirection: 'row', alignItems: 'stretch', gap: spacing.sm, minHeight: 36 }}
          >
            <View style={{ width: 24, alignItems: 'center' }}>
              <View
                style={{
                  flex: 1,
                  width: 2,
                  backgroundColor: index === 0 ? 'transparent' : colors.border,
                }}
              />
              <Marker stop={stop} theme={theme} />
              <View
                style={{
                  flex: 1,
                  width: 2,
                  backgroundColor: index === stops.length - 1 ? 'transparent' : colors.border,
                }}
              />
            </View>
            <View
              style={{
                flex: 1,
                flexDirection: 'row',
                flexWrap: 'wrap',
                alignItems: 'center',
                columnGap: spacing.xs,
                paddingVertical: spacing.xxs,
              }}
            >
              <Text
                variant={strong ? 'bodyStrong' : 'body'}
                color={stop.state === 'passed' ? 'textMuted' : 'text'}
              >
                {stop.name}
              </Text>
              {tags.length > 0 ? (
                <Text variant="bodyStrong" color="accentText">
                  {stop.state === 'current' ? `← ${tags.join(' · ')}` : tags.join(' · ')}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}
