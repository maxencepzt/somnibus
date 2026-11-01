import type {
  NativeActiveTrip,
  NativeAlarmEvent,
  NativeAlarmProgram,
  NativeLocationFix,
  NativeTripSession,
  NativeTripStatus,
  NativeVibrationSpec,
} from '../../../modules/somnibus-native';

import type { AlarmProgram, VibrationSpec } from '@/domain/alarm/types';
import type { AlarmPlayerEvent, RestoredTrip, TrackingSession } from '@/domain/ports';
import type { TripPlan } from '@/domain/planning/types';
import type { LocationFix } from '@/domain/trigger/types';
import type { TripStatus } from '@/domain/trip/types';

export function toNativeVibration(spec: VibrationSpec): NativeVibrationSpec {
  return {
    segments: spec.pattern.segments.map((s) => ({
      durationMs: s.durationMs,
      amplitude: s.amplitude,
    })),
    repeat: spec.pattern.repeat,
    intensity: spec.intensity,
  };
}

export function toNativeProgram(program: AlarmProgram): NativeAlarmProgram {
  return {
    steps: program.steps.map((step) => ({
      afterMs: step.afterMs,
      sound: step.sound
        ? { soundId: step.sound.soundId, volume: step.sound.volume, route: step.sound.route }
        : null,
      vibration: step.vibration ? toNativeVibration(step.vibration) : null,
    })),
    onHeadphonesLost: toNativeVibration(program.onHeadphonesLost),
    title: program.title,
    body: program.body,
  };
}

export function toNativeStatus(status: TripStatus): NativeTripStatus {
  return { ...status };
}

/** Ce que le natif persiste pour nous le rendre tel quel au redémarrage. */
interface SessionPayload {
  readonly v: 1;
  readonly plan: TripPlan;
  readonly program: AlarmProgram;
}

export function toNativeSession(session: TrackingSession): NativeTripSession {
  const payload: SessionPayload = { v: 1, plan: session.plan, program: session.program };
  return {
    sessionId: session.sessionId,
    geofence: {
      latitude: session.plan.zone.center.lat,
      longitude: session.plan.zone.center.lon,
      radiusMeters: session.plan.zone.radiusMeters,
    },
    program: toNativeProgram(session.program),
    status: toNativeStatus(session.status),
    payload: JSON.stringify(payload),
  };
}

function isSessionPayload(value: unknown): value is SessionPayload {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<SessionPayload>;
  return (
    candidate.v === 1 &&
    typeof candidate.plan === 'object' &&
    candidate.plan !== null &&
    Array.isArray(candidate.plan.stops) &&
    typeof candidate.program === 'object' &&
    candidate.program !== null &&
    Array.isArray(candidate.program.steps)
  );
}

/** null si la charge utile est illisible (version incompatible, corruption) : on repart de zéro. */
export function fromNativeActiveTrip(trip: NativeActiveTrip): RestoredTrip | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(trip.payload);
  } catch {
    return null;
  }
  if (!isSessionPayload(parsed)) return null;
  return {
    sessionId: trip.sessionId,
    plan: parsed.plan,
    program: parsed.program,
    alarming: trip.alarming,
  };
}

export function fromNativeFix(fix: NativeLocationFix): LocationFix {
  return {
    position: { lat: fix.latitude, lon: fix.longitude },
    accuracyMeters: fix.accuracyMeters,
    timestamp: fix.timestamp,
    source: fix.source,
  };
}

export function fromNativeAlarmEvent(event: NativeAlarmEvent): AlarmPlayerEvent {
  return event.type === 'stepReached'
    ? { type: 'stepReached', stepIndex: event.stepIndex, at: event.at }
    : { type: event.type, at: event.at };
}
