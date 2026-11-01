import { useCallback, useEffect, useRef, useState } from 'react';

import type { StartOutcome } from '@/application';
import type { PreflightWarning, TripPlan, TripRequest } from '@/domain';
import { useServices } from '@/state';

import type { PreflightSheetProps } from '../screens/PreflightSheet';
import { planErrorMessage, unexpectedStartMessage } from './format';
import { preflightFixOf, preflightIssueOf, proceedLabelOf } from './preflightCopy';

type OnStarted = (plan: TripPlan) => void;

interface PendingConfirmation {
  readonly request: TripRequest;
  readonly onStarted: OnStarted | undefined;
  readonly warnings: readonly PreflightWarning[];
}

export interface TripLauncher {
  /** Un démarrage est en cours (évite les doubles appuis). */
  readonly busy: boolean;
  /** Erreur à montrer (trajet impossible, résultat inattendu). */
  readonly message: string | null;
  clearMessage(): void;
  /** Démarre le trajet ; ouvre la feuille de contrôle si besoin. `onStarted` après un vrai départ. */
  launch(request: TripRequest, onStarted?: OnStarted): Promise<void>;
  /** Props de la feuille de contrôle avant départ, à rendre telle quelle. */
  readonly sheet: PreflightSheetProps;
}

/**
 * Démarrage d'un trajet commun à l'accueil (favori) et au récapitulatif.
 * `started` : rien à faire ici, l'observateur global ouvre l'écran du trajet.
 */
export function useTripLauncher(options: { onOpenAlarmSettings: () => void }): TripLauncher {
  const { trip, settings, permissions } = useServices();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingConfirmation | null>(null);
  const mounted = useRef(true);
  const { onOpenAlarmSettings } = options;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const handle = useCallback(
    (outcome: StartOutcome, request: TripRequest, onStarted: OnStarted | undefined) => {
      if (!mounted.current && outcome.kind !== 'started') return;
      switch (outcome.kind) {
        case 'started':
          setPending(null);
          onStarted?.(outcome.plan);
          return;
        case 'needsConfirmation':
        case 'blocked':
          setPending({ request, onStarted, warnings: outcome.warnings });
          return;
        case 'planError':
          setPending(null);
          setMessage(planErrorMessage(outcome.error));
          return;
        case 'busy':
          setPending(null);
          setMessage('Un trajet est déjà en cours.');
          return;
        case 'startFailed':
          setPending(null);
          setMessage(`Le suivi n’a pas pu démarrer : ${outcome.message}`);
          return;
        case 'cancelled':
          // Annulé pendant les vérifications : rien à dire.
          setPending(null);
          return;
        default:
          // Résultat ajouté plus tard côté application (ex. échec du démarrage natif).
          setPending(null);
          setMessage(unexpectedStartMessage(outcome as unknown));
      }
    },
    [],
  );

  const run = useCallback(
    async (request: TripRequest, onStarted: OnStarted | undefined, confirmed: boolean) => {
      setBusy(true);
      setMessage(null);
      try {
        const outcome = await trip.start(request, settings.loadAlarmSettings(), { confirmed });
        handle(outcome, request, onStarted);
      } catch (error: unknown) {
        if (mounted.current) {
          setPending(null);
          setMessage(unexpectedStartMessage({ error }));
        }
      } finally {
        if (mounted.current) setBusy(false);
      }
    },
    [trip, settings, handle],
  );

  const launch = useCallback(
    (request: TripRequest, onStarted?: OnStarted) => run(request, onStarted, false),
    [run],
  );

  const visibleWarnings = (pending?.warnings ?? []).filter((w) => w.severity !== 'info');
  const fix = preflightFixOf(pending?.warnings ?? []);

  const sheet: PreflightSheetProps = {
    visible: pending !== null,
    issues: visibleWarnings.map(preflightIssueOf),
    proceedLabel: proceedLabelOf(visibleWarnings),
    fixLabel: fix.label,
    onProceed: () => {
      if (pending === null || busy) return;
      void run(pending.request, pending.onStarted, true);
    },
    onFix: () => {
      if (pending === null) return;
      const current = pending;
      setPending(null);
      switch (fix.kind) {
        case 'request':
          void permissions
            .request(fix.permission)
            .then(() => run(current.request, current.onStarted, false))
            .catch(() => undefined);
          return;
        case 'settings':
          permissions.openSettings(fix.permission).catch(() => undefined);
          return;
        case 'alarmSettings':
          onOpenAlarmSettings();
      }
    },
    onDismiss: () => setPending(null),
  };

  return { busy, message, clearMessage: () => setMessage(null), launch, sheet };
}
