import { Histogram } from './median';

describe('Histogram', () => {
  it('returns null when empty', () => {
    expect(new Histogram().median()).toBeNull();
  });

  it('returns the middle value for an odd count', () => {
    const h = new Histogram();
    [120, 60, 60].forEach((v) => h.add(v));
    expect(h.median()).toBe(60);
    expect(h.count).toBe(3);
  });

  it('averages the two middle values for an even count', () => {
    const h = new Histogram();
    [90, 100].forEach((v) => h.add(v));
    expect(h.median()).toBe(95);
  });

  it('handles middle values falling in different buckets', () => {
    const h = new Histogram();
    [10, 10, 30, 30, 30, 50].forEach((v) => h.add(v));
    expect(h.median()).toBe(30);
    const g = new Histogram();
    [10, 10, 10, 30, 30, 30].forEach((v) => g.add(v));
    expect(g.median()).toBe(20);
  });
});
