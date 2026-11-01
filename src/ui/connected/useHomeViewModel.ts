import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import {
  favoriteToTripRequest,
  findLine,
  isDemoNetwork,
  planTrip,
  type Favorite,
  type PermissionKind,
  type PermissionStatus,
  type TransitNetwork,
} from '@/domain';
import { useFavorites, useServices, useTripIssues } from '@/state';

import type { FavoriteCardModel } from '../components/FavoriteCard';
import type { HomeScreenProps, PermissionWarning } from '../screens/HomeScreen';
import { formatClock, stationName, toPickerLine } from './format';
import { useTripLauncher, type TripLauncher, type TripStartedHandler } from './useTripLauncher';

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

interface PermissionCheck {
  readonly kind: PermissionKind;
  readonly tone: 'warning' | 'info';
  readonly title: (status: PermissionStatus) => string;
  readonly message: string;
}

const NOT_GRANTED = (label: string) => (status: PermissionStatus) =>
  status === 'denied' ? `${label} refusée` : `${label} pas encore autorisée`;

const LOCATION: PermissionCheck = {
  kind: 'locationForeground',
  tone: 'warning',
  title: NOT_GRANTED('Localisation'),
  message: "Somnibus ne peut pas te réveiller à l'approche de ta station.",
};
const NOTIFICATIONS: PermissionCheck = {
  kind: 'notifications',
  tone: 'warning',
  title: (status) =>
    status === 'denied' ? 'Notifications refusées' : 'Notifications pas encore autorisées',
  message: "L'alarme risque de rester discrète sur l'écran verrouillé.",
};
const safetyNet = (kind: 'alarms' | 'exactAlarm'): PermissionCheck => ({
  kind,
  tone: 'warning',
  title: NOT_GRANTED('Alarme de secours'),
  message: "Si la position se perd sous terre, rien ne sonnera à l'heure prévue.",
});
const FULL_SCREEN: PermissionCheck = {
  kind: 'fullScreenIntent',
  tone: 'warning',
  title: NOT_GRANTED('Alarme plein écran'),
  message: "L'alarme restera une simple notification sur l'écran verrouillé.",
};
const ALWAYS: PermissionCheck = {
  kind: 'locationAlways',
  tone: 'info',
  title: () => 'Localisation « Toujours » désactivée',
  message: "Si le téléphone ferme Somnibus, seule l'alarme de secours sonnera.",
};

/** Permissions à surveiller, de la plus grave à la moins grave. */
export function permissionChecksFor(platform: 'ios' | 'android'): readonly PermissionCheck[] {
  return platform === 'ios'
    ? [LOCATION, NOTIFICATIONS, safetyNet('alarms'), ALWAYS]
    : [LOCATION, NOTIFICATIONS, safetyNet('exactAlarm'), FULL_SCREEN, ALWAYS];
}

type HomeWarning = PermissionWarning & {
  readonly kind: PermissionKind;
  readonly status: PermissionStatus;
};

export type HomeViewModel = Omit<
  HomeScreenProps,
  'onNewTrip' | 'onOpenSettings' | 'onFavoriteOptions'
> & {
  readonly launcher: TripLauncher;
  /** Relit l'état des permissions et du mode simulé (retour au premier plan, focus). */
  refreshPermissions(): Promise<void>;
  removeFavorite(id: string): void;
  favoriteName(id: string): string;
};

/** Accueil branché : favoris réels, bandeaux, lancement d'un favori en un appui. */
export function useHomeViewModel(options: {
  onOpenAlarmSettings: () => void;
  onTripStarted?: TripStartedHandler | undefined;
}): HomeViewModel {
  const { network, permissions, positions, clock, deviceInfo, tracking, trip } = useServices();
  const issues = useTripIssues();
  const restoreFailed = issues.find((issue) => issue.kind === 'restoreFailed');
  const { favorites, markUsed, remove } = useFavorites();
  const launcher = useTripLauncher(options);
  const [warning, setWarning] = useState<HomeWarning | null>(null);
  const [simulated, setSimulated] = useState(tracking.currentSource === 'simulated');
  const [message, setMessage] = useState<string | null>(null);

  const cards = useMemo(() => {
    const now = clock.now();
    return favorites.flatMap((f) => {
      const card = cardOf(network, f, now);
      return card ? [card] : [];
    });
  }, [favorites, network, clock]);

  const refreshPermissions = useCallback(async () => {
    setSimulated(tracking.currentSource === 'simulated');
    try {
      const { platform } = await deviceInfo.get();
      const checks = permissionChecksFor(platform);
      const statuses = await Promise.all(checks.map((c) => permissions.status(c.kind)));
      const index = statuses.findIndex((st) => st === 'denied' || st === 'notDetermined');
      const check = checks[index];
      const status = statuses[index];
      setWarning(
        check && status
          ? {
              kind: check.kind,
              status,
              tone: check.tone,
              title: check.title(status),
              message: check.message,
            }
          : null,
      );
    } catch {
      setWarning(null);
    }
  }, [permissions, deviceInfo, tracking]);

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

  const onFixPermission = useCallback(() => {
    if (warning === null) return;
    const fix =
      warning.status === 'notDetermined'
        ? permissions.request(warning.kind).then(() => undefined)
        : permissions.openSettings(warning.kind);
    fix.then(refreshPermissions).catch(() => undefined);
  }, [warning, permissions, refreshPermissions]);

  const { busy, setPreparing, launch } = launcher;
  const onStartFavorite = async (id: string) => {
    const favorite = favorites.find((f) => f.id === id);
    if (!favorite || busy) return;
    setMessage(null);
    setPreparing(true);
    let position = null;
    try {
      position =
        favorite.originId === null ? ((await positions.current())?.position ?? null) : null;
    } catch {
      position = null;
    } finally {
      setPreparing(false);
    }
    const request = favoriteToTripRequest(favorite, position);
    if (!request.ok) {
      setMessage(
        'Position introuvable : impossible de savoir d’où tu pars. Lance un nouveau trajet pour choisir ta station.',
      );
      return;
    }
    await launch(request.value, () => markUsed(id));
  };

  return {
    favorites: cards,
    permissionWarning: warning,
    onFixPermission,
    demoNetwork: isDemoNetwork(network),
    interruptedTrip:
      restoreFailed?.kind === 'restoreFailed'
        ? `Somnibus n'a pas pu reprendre ton trajet. ${
            restoreFailed.nativeSafetyNetAt !== null
              ? `L'alarme de secours devrait sonner à ${formatClock(restoreFailed.nativeSafetyNetAt)}, sans certitude.`
              : "Rien ne garantit qu'une alarme de secours sonnera."
          } Relance le trajet si tu es encore dans le train.`
        : null,
    onDismissInterrupted: () => trip.dismissIssues(),
    simulated,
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
