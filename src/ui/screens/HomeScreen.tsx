import { View } from 'react-native';

import { Banner } from '../components/Banner';
import { FavoriteCard, type FavoriteCardModel } from '../components/FavoriteCard';
import { IconButton } from '../components/IconButton';
import { PrimaryButton } from '../components/PrimaryButton';
import { Screen } from '../components/Screen';
import { SectionTitle } from '../components/SectionTitle';
import { Text } from '../components/Text';
import { useTheme } from '../theme';

export interface PermissionWarning {
  /** « Localisation « Toujours » désactivée ». */
  readonly title: string;
  /** Conséquence, en une phrase. */
  readonly message?: string | undefined;
}

export interface HomeScreenProps {
  readonly favorites: readonly FavoriteCardModel[];
  /** Bandeau tant qu'une permission utile manque. */
  readonly permissionWarning: PermissionWarning | null;
  readonly onStartFavorite: (id: string) => void;
  readonly onFavoriteOptions?: ((id: string) => void) | undefined;
  readonly onNewTrip: () => void;
  readonly onOpenSettings: () => void;
  readonly onFixPermission: () => void;
}

/** Accueil (wireframe 1) : les favoris se lancent en un appui. */
export function HomeScreen({
  favorites,
  permissionWarning,
  onStartFavorite,
  onFavoriteOptions,
  onNewTrip,
  onOpenSettings,
  onFixPermission,
}: HomeScreenProps) {
  const { spacing } = useTheme();
  const empty = favorites.length === 0;

  return (
    <Screen
      title="Somnibus"
      headerRight={<IconButton glyph="⚙︎" accessibilityLabel="Réglages" onPress={onOpenSettings} />}
      footer={
        <PrimaryButton
          label="+ Nouveau trajet"
          accessibilityLabel="Nouveau trajet"
          accessibilityHint="Choisis une ligne et une station d'arrivée."
          onPress={onNewTrip}
        />
      }
    >
      {empty ? (
        <View style={{ gap: spacing.sm, paddingTop: spacing.lg }}>
          <Text variant="headline">Endors-toi, on te réveille.</Text>
          <Text color="textMuted">
            Choisis ta ligne et ta station : Somnibus te réveille un à trois arrêts avant, même sous
            terre.
          </Text>
        </View>
      ) : (
        <View style={{ gap: spacing.sm }}>
          <SectionTitle>Mes trajets</SectionTitle>
          {favorites.map((favorite) => (
            <FavoriteCard
              key={favorite.id}
              favorite={favorite}
              onPress={onStartFavorite}
              onLongPress={onFavoriteOptions}
            />
          ))}
        </View>
      )}

      {permissionWarning !== null ? (
        <Banner
          title={permissionWarning.title}
          message={permissionWarning.message}
          actionLabel="Corriger"
          actionHint="Ouvre l'étape d'autorisation."
          onAction={onFixPermission}
        />
      ) : null}
    </Screen>
  );
}
