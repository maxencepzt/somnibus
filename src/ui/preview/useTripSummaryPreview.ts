import { useState } from 'react';

import type { WakeStopsBefore } from '@/domain/planning/types';

import type { PreflightSheetProps } from '../screens/PreflightSheet';
import type { TripSummaryScreenProps } from '../screens/TripSummaryScreen';
import { findLine, stationsOf } from './sampleData';

type SummaryPreview = Omit<
  TripSummaryScreenProps,
  'onEditOrigin' | 'onEditAlarm' | 'onStart' | 'onBack'
>;
type PreflightPreview = Pick<PreflightSheetProps, 'issues' | 'proceedLabel' | 'fixLabel'>;

/** Aperçu du récapitulatif et du contrôle avant départ (aucun écouteur). */
export function useTripSummaryPreview(params: {
  lineId?: string | undefined;
  destinationId?: string | undefined;
  originId?: string | undefined;
}): { summary: SummaryPreview; preflight: PreflightPreview } {
  const line = findLine(params.lineId);
  const stations = stationsOf(line);
  const destinationName = params.destinationId || (stations[stations.length - 1] ?? '');
  const originName = params.originId || (line.shortName === 'B' ? 'Châtelet–Les Halles' : 'Nation');
  const [wakeStopsBefore, setWakeStopsBefore] = useState<WakeStopsBefore>(1);
  const [saveAsFavorite, setSaveAsFavorite] = useState(true);

  const from = stations.indexOf(originName);
  const to = stations.indexOf(destinationName);
  const step = to >= from ? -1 : 1;
  const between = Math.abs(to - from) - 1;
  const wakeOptions = ([1, 2, 3] as const).map((n) => ({
    value: n,
    stationName: stations[to + step * n] ?? '—',
    available: n <= between,
  }));

  return {
    summary: {
      line,
      originName,
      originFromPosition: !params.originId,
      destinationName,
      wakeOptions,
      wakeStopsBefore,
      alarmSummary: 'son + vibration, écouteurs seulement',
      saveAsFavorite,
      error: between < 1 ? 'Trop peu d’arrêts entre le départ et la destination.' : null,
      onChangeWakeStops: setWakeStopsBefore,
      onChangeSaveAsFavorite: setSaveAsFavorite,
    },
    preflight: {
      issues: [
        {
          id: 'headphones',
          icon: '🎧',
          title: 'Aucun écouteur connecté',
          message: 'En mode « écouteurs seulement », tu seras réveillé par vibration uniquement.',
          blocking: false,
        },
      ],
      proceedLabel: 'Partir en vibration',
      fixLabel: 'Choisir une autre alarme',
    },
  };
}
