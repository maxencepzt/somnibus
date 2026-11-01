import { intervalTicker, timeoutTimer } from './scheduling';

describe('intervalTicker', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('calls back at every interval until unsubscribed', () => {
    const callback = jest.fn();
    const stop = intervalTicker.every(1_000, callback);
    jest.advanceTimersByTime(3_500);
    expect(callback).toHaveBeenCalledTimes(3);
    stop();
    jest.advanceTimersByTime(5_000);
    expect(callback).toHaveBeenCalledTimes(3);
  });
});

describe('timeoutTimer', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('calls back once after the delay unless cancelled', () => {
    const fired = jest.fn();
    const cancelled = jest.fn();
    timeoutTimer.after(1_000, fired);
    const cancel = timeoutTimer.after(1_000, cancelled);
    cancel();
    jest.advanceTimersByTime(5_000);
    expect(fired).toHaveBeenCalledTimes(1);
    expect(cancelled).not.toHaveBeenCalled();
  });
});
