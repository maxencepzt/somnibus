import { useCallback, useState } from 'react';

import type { JournalTrip } from '@/domain';
import { useServices } from '@/state';

import type { JournalScreenProps, JournalTripView } from '../screens/JournalScreen';
import { formatDateTime } from './format';
import { shareJournalJson } from './journalExport';

function outcomeOf(trip: JournalTrip): string {
  const kinds = new Set(trip.entries.map((e) => e.kind));
  if (kinds.has('acknowledged')) return 'réveillé';
  if (kinds.has('cancelled')) return 'annulé';
  if (kinds.has('alarm')) return 'alarme sans réponse';
  return 'en cours ou interrompu';
}

export function journalTripView(trip: JournalTrip): JournalTripView {
  const started = trip.entries.find((e) => e.kind === 'tripStarted');
  const fixes = trip.entries.filter((e) => e.kind === 'fix').length;
  return {
    id: trip.id,
    dateLabel: formatDateTime(trip.startedAt),
    summary: started?.kind === 'tripStarted' ? started.summary : 'Trajet',
    detail: `${trip.entries.length} entrées dont ${fixes} positions, ${outcomeOf(trip)}`,
  };
}

/** Journal des trajets : liste locale, export JSON par la feuille de partage. */
export function useJournalViewModel(
  share: (tripId: string, json: string) => Promise<void> = shareJournalJson,
): Omit<JournalScreenProps, 'onBack'> {
  const { journal } = useServices();
  const [trips] = useState(() =>
    [...journal.list()].sort((a, b) => b.startedAt - a.startedAt).map(journalTripView),
  );
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onExport = useCallback(
    (tripId: string) => {
      setError(null);
      setExportingId(tripId);
      const fail = (e: unknown) =>
        setError(`Export impossible : ${e instanceof Error ? e.message : String(e)}`);
      let shared: Promise<void>;
      try {
        shared = share(tripId, journal.export(tripId));
      } catch (e: unknown) {
        shared = Promise.reject(e);
      }
      shared.catch(fail).finally(() => setExportingId(null));
    },
    [journal, share],
  );

  return { trips, exportingId, error, onExport };
}
