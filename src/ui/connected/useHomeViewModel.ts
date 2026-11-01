import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import {
  favoriteToTripRequest,
  findLine,
  isDemoNetwork,
  planTrip,
  type Favorite,
  type TransitNetwork,
} from '@/domain';
import { useFavorites, useServices } from '@/state';

import type { FavoriteCardModel } from '../components/FavoriteCard';
import type { HomeScreenProps, PermissionWarning } from '../screens/HomeScreen';
import { stationName, toPickerLine } from './format';
import { useTripLauncher, type TripLauncher } from './useTripLauncher';

function cardOf(
  network: TransitNetwork,
  favorite: Favorite,
  now: number,
): FavoriteCardModel | null {
  const line = findLine(network, favorite.lineId);
  if (!line) return null;
  let wake: string | null = null;
  if (favorite.originId !== null) {
    const plan = planTrip(
      network,
      {
        lineId: favorite.lineId,
        destinationId: favorite.destinationId,
        origin: { kind: 'station', stationId: favorite.originId },
        wakeStopsBefore: favorite.wakeStopsBefore,
      },
      now,
    );
    if (plan.ok) wake = plan.value.stops[plan.value.wakeIndex]?.name ?? null;
  }
  return {
    id: favorite.id,
    line: toPickerLine(line),
    destinationName: stationName(network, favorite.destinationId),
    wakeStationName: wake,
    originName: favorite.originId !== null ? stationName(network, favorite.originId) : null,
  };
}

export type HomeViewModel = Omit<
  HomeScreenProps,
  'onNewTrip' | 'onOpenSettings' | 'onFixPermission' | 'onFavoriteOptions'
> & {
  readonly launcher: TripLauncher;
  /** Relit l'état des permissions (retour des réglages système). */
  refreshPermissions(): Promise<void>;
  removeFavorite(id: string): void;
  favoriteName(id: string): string;
};

/** Accueil branché : favoris réels, bandeau de permission, lancement d'un favori en un appui. */
export function useHomeViewModel(options: { onOpenAlarmSettings: () => void }): HomeViewModel {
  const { network, permissions, positions, clock } = useServices();
  const { favorites, markUsed, remove } = useFavorites();
  const launcher = useTripLauncher(options);
  const [warning, setWarning] = useState<PermissionWarning | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const cards = useMemo(() => {
    const now = clock.now();
    return favorites.flatMap((f) => {
      const card = cardOf(network, f, now);
      return card ? [card] : [];
    });
  }, [favorites, network, clock]);

  const refreshPermissions = useCallback(async () => {
    try {
      const [foreground, always] = await Promise.all([
        permissions.status('locationForeground'),
        permissions.status('locationAlways'),
      ]);
      if (foreground === 'denied') {
        setWarning({
          title: 'Localisation refusée',
          message: "Somnibus ne peut pas te réveiller à l'approche de ta station.",
          tone: 'warning',
        });
      } else if (foreground === 'notDetermined') {
        setWarning({
          title: 'Localisation pas encore autorisée',
          message: 'Autorise-la pour que Somnibus suive ton trajet.',
          tone: 'warning',
        });
      } else if (always === 'denied' || always === 'notDetermined') {
        setWarning({
          title: 'Localisation « Toujours » désactivée',
          message: "Si le téléphone ferme Somnibus, seule l'alarme de secours sonnera.",
          tone: 'info',
        });
      } else {
        setWarning(null);
      }
    } catch {
      setWarning(null);
    }
  }, [permissions]);

  useEffect(() => {
    const first = setTimeout(() => void refreshPermissions(), 0);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshPermissions();
    });
    return () => {
      clearTimeout(first);
      subscription.remove();
    };
  }, [refreshPermissions]);

  const onStartFavorite = useCallback(
    async (id: string) => {
      const favorite = favorites.find((f) => f.id === id);
      if (!favorite || launcher.busy) return;
      setMessage(null);
      const position =
        favorite.originId === null ? ((await positions.current())?.position ?? null) : null;
      const request = favoriteToTripRequest(favorite, position);
      if (!request.ok) {
        setMessage(
          'Position introuvable : impossible de savoir d’où tu pars. Lance un nouveau trajet pour choisir ta station.',
        );
        return;
      }
      await launcher.launch(request.value, () => markUsed(id));
    },
    [favorites, launcher, positions, markUsed],
  );

  return {
    favorites: cards,
    permissionWarning: warning,
    demoNetwork: isDemoNetwork(network),
    message: message ?? launcher.message,
    onDismissMessage: () => {
      setMessage(null);
      launcher.clearMessage();
    },
    busy: launcher.busy,
    onStartFavorite: (id) => void onStartFavorite(id),
    launcher,
    refreshPermissions,
    removeFavorite: remove,
    favoriteName: (id) => {
      const card = cards.find((c) => c.id === id);
      return card ? `${card.line.shortName} → ${card.destinationName}` : '';
    },
  };
}
