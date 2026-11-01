import { useEffect, useRef } from 'react';
import { AccessibilityInfo, View } from 'react-native';

import { Banner } from '../components/Banner';
import { HoldToConfirmButton } from '../components/HoldToConfirmButton';
import { LineBadge, type LineBadgeLine } from '../components/LineBadge';
import { Screen } from '../components/Screen';
import { StopTimeline, type TimelineStop } from '../components/StopTimeline';
import { Text } from '../components/Text';
import { useTheme } from '../theme';

export interface TripIssueView {
  readonly id: string;
  /** Ce qui ne marche plus : « Localisation perdue ». */
  readonly title: string;
  /** Ce qui reste actif : « L'alarme de secours reste programmée à 08:42. » */
  readonly message: string;
}

export type SignalQuality = 'good' | 'approximate' | 'none';

export interface TripInProgressScreenProps {
  readonly line: LineBadgeLine;
  /** Direction : « La Défense ». */
  readonly headsign: string;
  /** Arrêts restants avant l'arrêt de réveil. */
  readonly stopsBeforeWake: number;
  readonly stops: readonly TimelineStop[];
  /** Heure de l'alarme de secours, déjà formatée (« 8 h 42 »), ou null si non programmée. */
  readonly safetyNetTime: string | null;
  /** Qualité du signal, dite en texte : « bon (GPS) », « approximatif (réseau) », « aucun ». */
  readonly signal: { readonly quality: SignalQuality; readonly label: string };
  /** Bandeau « Annuler » des premières secondes (parcours P1). */
  readonly undoVisible?: boolean | undefined;
  readonly onUndo?: (() => void) | undefined;
  /** Avertissements d'information du départ, montrés pendant le délai d'annulation. */
  readonly startNotice?: string | null | undefined;
  /** Incidents du trajet, du plus ancien au plus récent (seul le dernier est affiché). */
  readonly issues?: readonly TripIssueView[] | undefined;
  /** Positions fictives (banc d'essai) : signalé en haut de l'écran. */
  readonly simulated?: boolean | undefined;
  readonly onStop: () => void;
}

export function stopsBeforeWakeLabel(n: number): string {
  if (n <= 0) return 'Réveil maintenant';
  return `${n} ${n > 1 ? 'arrêts' : 'arrêt'} avant le réveil`;
}

/** Trajet en cours (wireframe 6) : le compteur d'arrêts est l'information principale. */
export function TripInProgressScreen({
  line,
  headsign,
  stopsBeforeWake,
  stops,
  safetyNetTime,
  signal,
  undoVisible = false,
  onUndo,
  simulated = false,
  issues = [],
  startNotice,
  onStop,
}: TripInProgressScreenProps) {
  const theme = useTheme();
  const { spacing } = theme;
  const spoken = stopsBeforeWakeLabel(stopsBeforeWake);
  const previous = useRef(stopsBeforeWake);
  const issueCount = useRef(issues.length);
  const latestIssue = issues[issues.length - 1];
  const otherIssues = issues.length - 1;

  // Annonce chaque gare franchie, pas l'affichage initial.
  useEffect(() => {
    if (previous.current !== stopsBeforeWake) {
      previous.current = stopsBeforeWake;
      AccessibilityInfo.announceForAccessibility(spoken);
    }
  }, [stopsBeforeWake, spoken]);

  // Annonce chaque nouvel incident.
  useEffect(() => {
    if (issues.length > issueCount.current && latestIssue !== undefined) {
      AccessibilityInfo.announceForAccessibility(`${latestIssue.title}. ${latestIssue.message}`);
    }
    issueCount.current = issues.length;
  }, [issues.length, latestIssue]);

  return (
    <Screen
      title={`vers ${headsign}`}
      titleAccessory={<LineBadge line={line} size="md" />}
      footer={<HoldToConfirmButton label="Arrêter le trajet" onConfirm={onStop} />}
    >
      {simulated ? (
        <Banner
          tone="info"
          title="Trajet simulé"
          message="Positions fictives : ta vraie position n'est pas suivie."
        />
      ) : null}

      {undoVisible && onUndo !== undefined ? (
        <Banner
          tone="info"
          title="Trajet lancé"
          actionLabel="Annuler"
          actionHint="Annule le trajet tout de suite."
          onAction={onUndo}
        />
      ) : null}

      {undoVisible && startNotice !== undefined && startNotice !== null ? (
        <Text variant="caption" color="textMuted">{`À savoir : ${startNotice}`}</Text>
      ) : null}

      <View
        accessible
        accessibilityLabel={spoken}
        accessibilityLiveRegion="polite"
        style={{ alignItems: 'center', paddingVertical: spacing.sm }}
      >
        {stopsBeforeWake > 0 ? (
          <>
            <Text variant="display" align="center">
              {String(stopsBeforeWake)}
            </Text>
            <Text variant="headline" color="textMuted" align="center">
              {stopsBeforeWake > 1 ? 'arrêts avant le réveil' : 'arrêt avant le réveil'}
            </Text>
          </>
        ) : (
          <Text variant="title" align="center">
            Réveil maintenant
          </Text>
        )}
      </View>

      {latestIssue !== undefined ? (
        <View style={{ gap: spacing.xxs }}>
          <Banner title={latestIssue.title} message={latestIssue.message} />
          {otherIssues > 0 ? (
            <Text variant="caption" color="textMuted">
              {`+${otherIssues} ${otherIssues > 1 ? 'autres incidents' : 'autre incident'} (détail dans le journal)`}
            </Text>
          ) : null}
        </View>
      ) : null}

      <StopTimeline stops={stops} />

      <View style={{ gap: spacing.xxs }}>
        <Text color="textMuted">
          {safetyNetTime !== null
            ? `Alarme de secours : ${safetyNetTime}`
            : 'Alarme de secours : non programmée'}
        </Text>
        <Text color={signal.quality === 'none' ? 'danger' : 'textMuted'}>
          {`Signal : ${signal.label}`}
        </Text>
      </View>
    </Screen>
  );
}
