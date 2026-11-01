import fixture from '../../../fixtures/network.fixture.json';
import type { PreflightWarning, TransitNetwork } from '@/domain';

import {
  alarmSummaryOf,
  formatClock,
  lineGroupsOf,
  planErrorMessage,
  recentLinesOf,
  signalOf,
  unexpectedStartMessage,
} from './format';
import { preflightFixOf, preflightIssueOf, proceedLabelOf } from './preflightCopy';
import { tripIssueView } from './useActiveTripViewModels';

const network = fixture as unknown as TransitNetwork;

function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error(`index ${index} absent`);
  return item;
}

describe('format', () => {
  it('groups lines by mode in natural order', () => {
    const lines = [
      { ...at(network.lines, 0), id: 'a', shortName: '10' },
      { ...at(network.lines, 0), id: 'b', shortName: '3b' },
      { ...at(network.lines, 0), id: 'c', shortName: '2' },
      at(network.lines, 1),
    ];
    const groups = lineGroupsOf({ ...network, lines });
    expect(groups.map((g) => [g.title, g.lines.map((l) => l.shortName)])).toEqual([
      ['Métro', ['2', '3b', '10']],
      ['RER', ['B']],
    ]);
  });

  it('dedupes recent lines and skips unknown ones', () => {
    const ids = ['IDFM:C01743', 'nope', 'IDFM:C01743', 'IDFM:C01371'];
    expect(recentLinesOf(network, ids).map((l) => l.shortName)).toEqual(['B', '1']);
  });

  it('formats the safety-net time as HH:MM', () => {
    const at = new Date(2026, 10, 2, 8, 5).getTime();
    expect(formatClock(at)).toBe('08:05');
  });

  it('describes the signal in words', () => {
    const fix = (accuracyMeters: number) => ({
      position: { lat: 0, lon: 0 },
      accuracyMeters,
      timestamp: 0,
      source: 'gps' as const,
    });
    expect(signalOf(null).quality).toBe('none');
    expect(signalOf(fix(20))).toEqual({ quality: 'good', label: 'précis (GPS)' });
    expect(signalOf(fix(400))).toEqual({ quality: 'approximate', label: 'approximatif (réseau)' });
    expect(signalOf(fix(3000))).toEqual({ quality: 'none', label: 'faible' });
  });

  it('summarises the alarm mode', () => {
    const base = {
      output: 'soundAndVibration',
      headphonesOnly: true,
      vibrationPatternId: 'crescendo',
      soundId: 'gentleChime',
      escalationDelaySeconds: 30,
    } as const;
    expect(alarmSummaryOf(base)).toBe('son + vibration, écouteurs seulement');
    expect(alarmSummaryOf({ ...base, output: 'vibration' })).toBe('vibration');
    expect(alarmSummaryOf({ ...base, output: 'sound', headphonesOnly: false })).toBe('son');
  });

  it('explains planning errors', () => {
    expect(planErrorMessage({ code: 'ORIGIN_TOO_FAR', distanceMeters: 2400 })).toBe(
      'Tu es à 2,4 km de la ligne : choisis ta station de départ.',
    );
    expect(planErrorMessage({ code: 'SAME_STATION' })).toMatch(/même station/);
    expect(planErrorMessage({ code: 'NO_ROUTE' })).toMatch(/Aucun train/);
  });

  it('turns an unknown start outcome into a readable message', () => {
    expect(unexpectedStartMessage({ kind: 'startFailed', error: new Error('GPS coupé') })).toBe(
      'Le trajet n’a pas pu démarrer : GPS coupé',
    );
    expect(unexpectedStartMessage({ kind: 'weird' })).toMatch(/Réessaie/);
  });
});

describe('preflight copy', () => {
  const noHeadphones: PreflightWarning = {
    code: 'NO_HEADPHONES',
    severity: 'warning',
    fallback: 'vibration',
  };

  it('has French copy for every warning', () => {
    const all: PreflightWarning[] = [
      { code: 'LOCATION_DENIED', severity: 'blocking' },
      { code: 'LOCATION_NOT_REQUESTED', severity: 'blocking' },
      noHeadphones,
      { code: 'LOW_MEDIA_VOLUME', severity: 'warning', volume: 0.1 },
      { code: 'NOTIFICATIONS_DENIED', severity: 'warning' },
      { code: 'SAFETY_NET_UNAVAILABLE', severity: 'warning', permission: 'exactAlarm' },
      { code: 'FULL_SCREEN_ALARM_DENIED', severity: 'warning' },
      { code: 'BACKGROUND_LOCATION_DENIED', severity: 'info' },
      { code: 'BATTERY_OPTIMIZED', severity: 'info' },
      { code: 'NO_BACKGROUND_PROTECTION', severity: 'warning', permission: 'alarms' },
      { code: 'NOTIFICATIONS_NOT_REQUESTED', severity: 'info' },
      { code: 'SAFETY_NET_NOT_REQUESTED', severity: 'info', permission: 'exactAlarm' },
    ];
    for (const warning of all) {
      const issue = preflightIssueOf(warning);
      expect(issue.title.length).toBeGreaterThan(0);
      expect(issue.blocking).toBe(warning.severity === 'blocking');
    }
    expect(preflightIssueOf(at(all, 3)).title).toBe('Volume média à 10 %');
  });

  it('picks the fix and proceed labels from the main warning', () => {
    expect(proceedLabelOf([noHeadphones])).toBe('Partir en vibration');
    expect(proceedLabelOf([{ code: 'NOTIFICATIONS_DENIED', severity: 'warning' }])).toBe(
      'Partir quand même',
    );
    expect(preflightFixOf([noHeadphones])).toEqual({
      kind: 'alarmSettings',
      label: 'Choisir une autre alarme',
    });
    expect(
      preflightFixOf([
        { code: 'SAFETY_NET_UNAVAILABLE', severity: 'warning', permission: 'alarms' },
      ]),
    ).toEqual({ kind: 'settings', permission: 'alarms', label: 'Ouvrir les réglages' });
  });
});

describe('trip issues copy', () => {
  it('says what stopped working and what remains active', () => {
    const at = new Date(2026, 10, 2, 8, 42).getTime();
    expect(
      tripIssueView({ kind: 'trackingLost', at: 1, code: 'permissionRevoked', message: 'x' }, at),
    ).toEqual({
      id: 'trackingLost-1',
      title: 'Localisation perdue',
      message: "L'alarme de secours reste programmée à 08:42.",
    });
    expect(tripIssueView({ kind: 'safetyNetNotScheduled', at: 2, message: 'x' }, null).title).toBe(
      'Alarme de secours non programmée',
    );
    expect(
      tripIssueView({ kind: 'commandFailed', at: 3, command: 'UPDATE_STATUS', message: 'x' }, null)
        .message,
    ).toBe('Le réveil reste actif.');
    expect(
      tripIssueView({ kind: 'alarmPlaybackFailed', at: 4, message: 'x' }, null).message,
    ).toMatch(/reprogrammée/);
  });
});
