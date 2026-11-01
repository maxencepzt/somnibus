import { buildAlarmProgramForPlan, DEFAULT_ALARM_SETTINGS } from '../alarm/program';
import { HEADPHONES, metroPlan, T0 } from '../testing/builders';
import { statusOfState, toTripStatus } from './status';
import type { TripState } from './types';

const plan = metroPlan(2);
const program = buildAlarmProgramForPlan(DEFAULT_ALARM_SETTINGS, HEADPHONES, plan);

describe('toTripStatus', () => {
  it('shows the line, the wake stop, the destination and the stops left before waking', () => {
    expect(toTripStatus(plan, 1, 'riding')).toEqual({
      lineShortName: 'M',
      lineColor: '#FFCD00',
      lineTextColor: '#000000',
      wakeStationName: 'm3',
      destinationName: 'm5',
      stopsBeforeWake: 2,
      phase: 'riding',
    });
  });

  it('never counts negative stops', () => {
    expect(toTripStatus(plan, 5, 'riding').stopsBeforeWake).toBe(0);
  });

  it('shows zero stops while alarming', () => {
    expect(toTripStatus(plan, 0, 'alarming').stopsBeforeWake).toBe(0);
  });
});

describe('statusOfState', () => {
  it('returns the status of an active trip', () => {
    const riding: TripState = {
      phase: 'riding',
      plan,
      program,
      progress: { reachedIndex: 2, lastFix: null },
      startedAt: T0,
      safetyNetAt: plan.safetyNetAt,
    };
    expect(statusOfState(riding)?.stopsBeforeWake).toBe(1);
  });

  it('returns null outside a trip', () => {
    expect(statusOfState({ phase: 'idle' })).toBeNull();
    expect(statusOfState({ phase: 'cancelled', plan, cancelledAt: T0 })).toBeNull();
  });
});
