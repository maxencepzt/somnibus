import { useEffect, useMemo, useState } from 'react';

import {
  findDuplicate,
  findLine,
  MAX_ORIGIN_DISTANCE_METERS,
  nearestLineStation,
  planTrip,
  type StationId,
  type WakeStopsBefore,
} from '@/domain';
import { useAlarmSettings, useFavorites, useServices } from '@/state';

import type { TripSummaryScreenProps, WakeOption } from '../screens/TripSummaryScreen';
import { alarmSummaryOf, planErrorMessage, stationName, toPickerLine } from './format';
import { useTripLauncher, type TripLauncher, type TripStartedHandler } from './useTripLauncher';

const POSITION_MISSING = 'Position introuvable : choisis ta station de départ.';

type Origin =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly stationId: StationId; readonly fromPosition: boolean }
  | { readonly status: 'missing'; readonly reason: string };

export type TripSummaryViewModel =
  | { readonly status: 'loading' }
  | { readonly status: 'unknownLine' }
  | {
      readonly status: 'ready';
      readonly summary: Omit<TripSummaryScreenProps, 'onEditOrigin' | 'onEditAlarm' | 'onBack'>;
      readonly launcher: TripLauncher;
    };

/**
 * Récapitulatif branché : origine choisie ou déduite de la position, options 1/2/3 calculées par
 * `planTrip`, enregistrement en favori au départ effectif.
 */
export function useTripSummaryViewModel(
  params: {
    lineId?: string | undefined;
    destinationId?: string | undefined;
    originId?: string | undefined;
  },
  options: { onOpenAlarmSettings: () => void; onTripStarted?: TripStartedHandler | undefined },
): TripSummaryViewModel {
  const { network, positions, clock } = useServices();
  const { favorites, add } = useFavorites();
  const [settings] = useAlarmSettings();
  const launcher = useTripLauncher(options);
  const [wakeStopsBefore, setWakeStopsBefore] = useState<WakeStopsBefore>(1);
  const [saveAsFavorite, setSaveAsFavorite] = useState(true);
  const [positionOrigin, setPositionOrigin] = useState<Origin>({ status: 'loading' });

  const { lineId, destinationId, originId } = params;
  const line = lineId ? findLine(network, lineId) : undefined;

  useEffect(() => {
    if (originId || !line) return undefined;
    let active = true;
    positions
      .current()
      .then((current) => {
        if (!active) return;
        if (current === null) {
          setPositionOrigin({
            status: 'missing',
            reason: POSITION_MISSING,
          });
          return;
        }
        const nearest = nearestLineStation(network, line, current.position);
        if (nearest === null) {
          setPositionOrigin({ status: 'missing', reason: POSITION_MISSING });
          return;
        }
        if (nearest.distanceMeters > MAX_ORIGIN_DISTANCE_METERS) {
          setPositionOrigin({
            status: 'missing',
            reason: planErrorMessage({
              code: 'ORIGIN_TOO_FAR',
              distanceMeters: nearest.distanceMeters,
            }),
          });
          return;
        }
        setPositionOrigin({ status: 'ready', stationId: nearest.station.id, fromPosition: true });
      })
      .catch(() => {
        if (active) {
          setPositionOrigin({
            status: 'missing',
            reason: POSITION_MISSING,
          });
        }
      });
    return () => {
      active = false;
    };
  }, [network, positions, line, originId]);

  const origin: Origin = originId
    ? { status: 'ready', stationId: originId, fromPosition: false }
    : positionOrigin;
  const originStationId = origin.status === 'ready' ? origin.stationId : null;

  const plans = useMemo(() => {
    if (!line || !destinationId || originStationId === null) return null;
    const now = clock.now();
    return ([1, 2, 3] as const).map((n) => ({
      n,
      result: planTrip(
        network,
        {
          lineId: line.id,
          destinationId,
          origin: { kind: 'station', stationId: originStationId },
          wakeStopsBefore: n,
        },
        now,
      ),
    }));
  }, [network, clock, line, destinationId, originStationId]);

  if (!line || !destinationId) return { status: 'unknownLine' };
  if (origin.status === 'loading') return { status: 'loading' };

  const wakeOptions: WakeOption[] = (plans ?? []).map(({ n, result }) => ({
    value: n,
    stationName: result.ok ? (result.value.stops[result.value.wakeIndex]?.name ?? '—') : '—',
    available: result.ok,
  }));
  const firstError = plans?.find((p) => !p.result.ok && p.result.error.code !== 'TOO_FEW_STOPS');
  const noneAvailable = plans !== null && plans.every((p) => !p.result.ok);
  const error =
    origin.status === 'missing'
      ? origin.reason
      : firstError !== undefined && !firstError.result.ok
        ? planErrorMessage(firstError.result.error)
        : noneAvailable && plans?.[0] !== undefined && !plans[0].result.ok
          ? planErrorMessage(plans[0].result.error)
          : null;
  const selected = wakeOptions.find((o) => o.value === wakeStopsBefore && o.available)
    ? wakeStopsBefore
    : (wakeOptions.find((o) => o.available)?.value ?? 1);

  const canSaveAsFavorite =
    originStationId !== null &&
    findDuplicate(favorites, { lineId: line.id, originId: originStationId, destinationId }) ===
      undefined;

  const save = saveAsFavorite && canSaveAsFavorite;
  const onStart = () => {
    if (originStationId === null || error !== null) return;
    void launcher.launch(
      {
        lineId: line.id,
        destinationId,
        origin: { kind: 'station', stationId: originStationId },
        wakeStopsBefore: selected,
      },
      (plan) => {
        if (!save) return;
        add({
          lineId: line.id,
          originId: plan.stops[0]?.id ?? originStationId,
          destinationId,
          wakeStopsBefore: selected,
        });
      },
    );
  };

  return {
    status: 'ready',
    launcher,
    summary: {
      line: toPickerLine(line),
      originName: originStationId !== null ? stationName(network, originStationId) : 'à choisir',
      originFromPosition: origin.status === 'ready' && origin.fromPosition,
      destinationName: stationName(network, destinationId),
      wakeOptions,
      wakeStopsBefore: selected,
      alarmSummary: alarmSummaryOf(settings),
      saveAsFavorite: save,
      canSaveAsFavorite,
      error,
      starting: launcher.busy,
      onChangeWakeStops: setWakeStopsBefore,
      onChangeSaveAsFavorite: setSaveAsFavorite,
      onStart,
    },
  };
}
