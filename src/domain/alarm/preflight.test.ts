import { DEFAULT_ALARM_SETTINGS } from './program';
import {
  hasBlockingWarning,
  LOW_MEDIA_VOLUME_THRESHOLD,
  preflightChecks,
  requiresConfirmation,
  type PermissionSnapshot,
} from './preflight';
import type { AlarmSettings, AudioRoute } from './types';

const HEADPHONES: AudioRoute = { headphones: true, kind: 'wired' };
const SPEAKER: AudioRoute = { headphones: false, kind: 'none' };
const ALL_GRANTED: PermissionSnapshot = {
  locationForeground: 'granted',
  locationAlways: 'granted',
  notifications: 'granted',
  alarms: 'granted',
  fullScreenIntent: 'notApplicable',
  exactAlarm: 'notApplicable',
  batteryOptimization: 'notApplicable',
};
const settings = (overrides: Partial<AlarmSettings> = {}): AlarmSettings => ({
  ...DEFAULT_ALARM_SETTINGS,
  ...overrides,
});
const codes = (...args: Parameters<typeof preflightChecks>) =>
  preflightChecks(...args).map((w) => w.code);

describe('preflightChecks', () => {
  it('has nothing to say when everything is ready', () => {
    expect(preflightChecks(DEFAULT_ALARM_SETTINGS, HEADPHONES, 0.6, ALL_GRANTED)).toEqual([]);
  });

  it('warns that the alarm will only vibrate without headphones in headphones-only mode', () => {
    expect(preflightChecks(DEFAULT_ALARM_SETTINGS, SPEAKER, 0.6, ALL_GRANTED)).toEqual([
      { code: 'NO_HEADPHONES', severity: 'warning', fallback: 'vibration' },
    ]);
  });

  it('does not mention headphones for a vibration-only alarm', () => {
    expect(codes(settings({ output: 'vibration' }), SPEAKER, 0.6, ALL_GRANTED)).toEqual([]);
  });

  it('warns about a low media volume when a sound will play', () => {
    expect(preflightChecks(DEFAULT_ALARM_SETTINGS, HEADPHONES, 0.1, ALL_GRANTED)).toEqual([
      { code: 'LOW_MEDIA_VOLUME', severity: 'warning', volume: 0.1 },
    ]);
    expect(
      codes(DEFAULT_ALARM_SETTINGS, HEADPHONES, LOW_MEDIA_VOLUME_THRESHOLD, ALL_GRANTED),
    ).toEqual([]);
  });

  it('ignores the media volume when the sound uses the system alarm output', () => {
    expect(codes(settings({ headphonesOnly: false }), SPEAKER, 0.05, ALL_GRANTED)).toEqual([]);
  });

  it('ignores the media volume when no sound will play', () => {
    expect(codes(settings({ output: 'vibration' }), HEADPHONES, 0, ALL_GRANTED)).toEqual([]);
    expect(codes(DEFAULT_ALARM_SETTINGS, SPEAKER, 0, ALL_GRANTED)).toEqual(['NO_HEADPHONES']);
  });

  it('ignores an unreadable media volume', () => {
    expect(codes(DEFAULT_ALARM_SETTINGS, HEADPHONES, Number.NaN, ALL_GRANTED)).toEqual([]);
  });

  it('blocks the trip when location is denied', () => {
    const warnings = preflightChecks(DEFAULT_ALARM_SETTINGS, HEADPHONES, 0.6, {
      ...ALL_GRANTED,
      locationForeground: 'denied',
    });
    expect(warnings).toEqual([{ code: 'LOCATION_DENIED', severity: 'blocking' }]);
    expect(hasBlockingWarning(warnings)).toBe(true);
  });

  it('blocks the trip until location has been asked for', () => {
    expect(
      preflightChecks(DEFAULT_ALARM_SETTINGS, HEADPHONES, 0.6, {
        ...ALL_GRANTED,
        locationForeground: 'notDetermined',
      }),
    ).toEqual([{ code: 'LOCATION_NOT_REQUESTED', severity: 'blocking' }]);
  });

  it('warns when notifications are denied', () => {
    expect(
      codes(DEFAULT_ALARM_SETTINGS, HEADPHONES, 0.6, { ...ALL_GRANTED, notifications: 'denied' }),
    ).toEqual(['NOTIFICATIONS_DENIED']);
  });

  it('warns that the safety net is unavailable without alarm permissions', () => {
    expect(
      preflightChecks(DEFAULT_ALARM_SETTINGS, HEADPHONES, 0.6, {
        ...ALL_GRANTED,
        alarms: 'denied',
      }),
    ).toEqual([{ code: 'SAFETY_NET_UNAVAILABLE', severity: 'warning', permission: 'alarms' }]);
    expect(
      preflightChecks(DEFAULT_ALARM_SETTINGS, HEADPHONES, 0.6, {
        ...ALL_GRANTED,
        exactAlarm: 'denied',
      }),
    ).toEqual([{ code: 'SAFETY_NET_UNAVAILABLE', severity: 'warning', permission: 'exactAlarm' }]);
  });

  it('warns when the full-screen alarm is not allowed', () => {
    expect(
      codes(DEFAULT_ALARM_SETTINGS, HEADPHONES, 0.6, {
        ...ALL_GRANTED,
        fullScreenIntent: 'denied',
      }),
    ).toEqual(['FULL_SCREEN_ALARM_DENIED']);
  });

  it('only informs about background location and battery optimisation', () => {
    const warnings = preflightChecks(DEFAULT_ALARM_SETTINGS, HEADPHONES, 0.6, {
      ...ALL_GRANTED,
      locationAlways: 'denied',
      batteryOptimization: 'denied',
    });
    expect(warnings).toEqual([
      { code: 'BACKGROUND_LOCATION_DENIED', severity: 'info' },
      { code: 'BATTERY_OPTIMIZED', severity: 'info' },
    ]);
    expect(requiresConfirmation(warnings)).toBe(false);
  });

  it('lists blocking problems first, then warnings, then information', () => {
    const warnings = preflightChecks(DEFAULT_ALARM_SETTINGS, SPEAKER, 0.6, {
      locationForeground: 'denied',
      locationAlways: 'denied',
      notifications: 'denied',
    });
    expect(warnings.map((w) => w.severity)).toEqual(['blocking', 'warning', 'warning', 'info']);
    expect(requiresConfirmation(warnings)).toBe(true);
  });

  it('merges a missing background location and a missing safety net into one warning', () => {
    expect(
      preflightChecks(DEFAULT_ALARM_SETTINGS, HEADPHONES, 0.6, {
        ...ALL_GRANTED,
        locationAlways: 'denied',
        exactAlarm: 'denied',
      }),
    ).toEqual([
      { code: 'NO_BACKGROUND_PROTECTION', severity: 'warning', permission: 'exactAlarm' },
    ]);
  });

  it('warns about notifications and informs about alarms never asked for', () => {
    expect(
      preflightChecks(DEFAULT_ALARM_SETTINGS, HEADPHONES, 0.6, {
        ...ALL_GRANTED,
        notifications: 'notDetermined',
        alarms: 'notDetermined',
        exactAlarm: 'notDetermined',
      }),
    ).toEqual([
      { code: 'NOTIFICATIONS_NOT_REQUESTED', severity: 'warning' },
      { code: 'SAFETY_NET_NOT_REQUESTED', severity: 'info', permission: 'alarms' },
      { code: 'SAFETY_NET_NOT_REQUESTED', severity: 'info', permission: 'exactAlarm' },
    ]);
  });

  it('stays silent about permissions it was not told about', () => {
    expect(preflightChecks(DEFAULT_ALARM_SETTINGS, HEADPHONES, 0.6, {})).toEqual([]);
  });
});
