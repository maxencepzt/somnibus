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
  /** `warning` : le réveil ne marchera pas. `info` : il marchera moins bien. Par défaut `warning`. */
  readonly tone?: 'warning' | 'info' | undefined;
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
  /** Le trajet en cours n'a pas pu être repris au démarrage. */
  readonly interruptedTrip?: string | null | undefined;
  readonly onDismissInterrupted?: (() => void) | undefined;
  /** Positions simulées au prochain trajet (banc d'essai). */
  readonly simulated?: boolean | undefined;
  /** Réseau de démonstration embarqué : quelques lignes seulement. */
  readonly demoNetwork?: boolean | undefined;
  /** Message après un lancement impossible (position introuvable, trajet impossible…). */
  readonly message?: string | null | undefined;
  readonly onDismissMessage?: (() => void) | undefined;
  /** Un favori est en cours de lancement : on évite les doubles appuis. */
  readonly busy?: boolean | undefined;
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
  demoNetwork = false,
  simulated = false,
  interruptedTrip,
  onDismissInterrupted,
  message,
  onDismissMessage,
  busy = false,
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
      {interruptedTrip !== undefined && interruptedTrip !== null ? (
        <Banner
          title="Trajet interrompu"
          message={interruptedTrip}
          actionLabel={onDismissInterrupted !== undefined ? 'Compris' : undefined}
          onAction={onDismissInterrupted}
        />
      ) : null}

      {message !== undefined && message !== null ? (
        <Banner
          title={message}
          actionLabel={onDismissMessage !== undefined ? 'Fermer' : undefined}
          onAction={onDismissMessage}
          testID="home-message"
        />
      ) : null}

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
              disabled={busy}
              onLongPress={onFavoriteOptions}
            />
          ))}
        </View>
      )}

      {permissionWarning !== null ? (
        <Banner
          tone={permissionWarning.tone ?? 'warning'}
          title={permissionWarning.title}
          message={permissionWarning.message}
          actionLabel="Corriger"
          actionHint="Ouvre l'autorisation concernée."
          onAction={onFixPermission}
        />
      ) : null}

      {simulated ? (
        <Banner
          tone="info"
          title="Mode simulé actif"
          message="Le prochain trajet utilisera des positions fictives (banc d'essai)."
        />
      ) : null}

      {demoNetwork ? (
        <Banner
          tone="info"
          title="Réseau de démonstration"
          message="Seules quelques lignes sont disponibles dans cette version."
        />
      ) : null}
    </Screen>
  );
}
