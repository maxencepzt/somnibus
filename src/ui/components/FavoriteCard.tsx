import { Pressable, View, type AccessibilityActionEvent } from 'react-native';

import { lightHaptic } from '../feedback';
import { useTheme } from '../theme';
import { LineBadge, lineAccessibilityLabel, type LineBadgeLine } from './LineBadge';
import { Text } from './Text';

export interface FavoriteCardModel {
  readonly id: string;
  readonly line: LineBadgeLine;
  readonly destinationName: string;
  /** null : arrêt de réveil inconnu (trajet impossible à planifier) : destination seule. */
  readonly wakeStationName: string | null;
  /** null : départ déduit de la position au lancement. */
  readonly originName: string | null;
}

export interface FavoriteCardProps {
  readonly favorite: FavoriteCardModel;
  /** Lance le trajet. */
  readonly onPress: (id: string) => void;
  /** Un lancement est déjà en cours : la carte est inactive. */
  readonly disabled?: boolean | undefined;
  /** Modifier, supprimer, réordonner. */
  readonly onLongPress?: ((id: string) => void) | undefined;
}

export function favoriteAccessibilityLabel(f: FavoriteCardModel): string {
  const origin = f.originName ?? 'ta position';
  const wake = f.wakeStationName !== null ? ` Réveil à ${f.wakeStationName}.` : '';
  return `${lineAccessibilityLabel(f.line)} vers ${f.destinationName}.${wake} Depuis ${origin}.`;
}

/** Carte entière tactile (≥ 88 pt) : un appui lance le trajet. */
export function FavoriteCard({
  favorite,
  onPress,
  onLongPress,
  disabled = false,
}: FavoriteCardProps) {
  const theme = useTheme();
  const { colors, spacing } = theme;
  const stacked = theme.largeText;

  const launch = () => {
    if (disabled) return;
    lightHaptic();
    onPress(favorite.id);
  };

  const actions = [{ name: 'activate', label: 'Lancer le trajet' }];
  if (onLongPress) actions.push({ name: 'longpress', label: 'Modifier ou supprimer' });

  const onAccessibilityAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === 'activate') launch();
    if (event.nativeEvent.actionName === 'longpress') onLongPress?.(favorite.id);
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={favoriteAccessibilityLabel(favorite)}
      accessibilityHint={
        onLongPress ? 'Lance le trajet. Appui long pour modifier.' : 'Lance le trajet.'
      }
      accessibilityActions={actions}
      onAccessibilityAction={onAccessibilityAction}
      disabled={disabled}
      accessibilityState={{ disabled, busy: disabled }}
      onPress={launch}
      onLongPress={onLongPress ? () => onLongPress(favorite.id) : undefined}
      style={({ pressed }) => ({
        minHeight: theme.touch.card,
        flexDirection: stacked ? 'column' : 'row',
        alignItems: stacked ? 'flex-start' : 'center',
        gap: spacing.md,
        padding: spacing.md,
        borderRadius: theme.radii.md,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: pressed ? colors.surfaceRaised : colors.surface,
      })}
    >
      <LineBadge line={favorite.line} size="lg" decorative />
      <View style={{ flex: stacked ? undefined : 1, gap: spacing.xxs }}>
        <Text variant="headline">{`→ ${favorite.destinationName}`}</Text>
        {favorite.wakeStationName !== null ? (
          <Text color="textMuted">{`réveil à ${favorite.wakeStationName}`}</Text>
        ) : null}
        <Text color="textMuted">{`depuis ${favorite.originName ?? 'ta position'}`}</Text>
      </View>
      {stacked ? null : (
        <Text
          variant="title"
          color="accentText"
          accessibilityElementsHidden
          importantForAccessibility="no"
        >
          ▶
        </Text>
      )}
    </Pressable>
  );
}
