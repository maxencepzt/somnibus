import { intervalTicker } from './scheduling';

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
