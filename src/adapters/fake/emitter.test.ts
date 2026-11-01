import { Emitter } from './emitter';

describe('Emitter', () => {
  it('delivers values to subscribers until they unsubscribe', () => {
    const emitter = new Emitter<number>();
    const received: number[] = [];
    const unsubscribe = emitter.subscribe((v) => received.push(v));
    emitter.emit(1);
    unsubscribe();
    emitter.emit(2);
    expect(received).toEqual([1]);
    expect(emitter.size).toBe(0);
  });
});
