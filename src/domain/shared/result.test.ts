import { err, ok } from './result';

describe('Result', () => {
  it('wraps a success value', () => {
    expect(ok(42)).toEqual({ ok: true, value: 42 });
  });

  it('wraps an expected error', () => {
    expect(err({ code: 'NOPE' })).toEqual({ ok: false, error: { code: 'NOPE' } });
  });
});
