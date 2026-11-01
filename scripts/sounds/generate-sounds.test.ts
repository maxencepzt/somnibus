import { encodeWav, render, SOUNDS } from './generate-sounds';

describe('sound generation', () => {
  it('encodes a valid mono 16-bit PCM wav header', () => {
    const wav = encodeWav(new Float32Array([0, 1, -1]));
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.toString('ascii', 8, 12)).toBe('WAVE');
    expect(wav.readUInt16LE(22)).toBe(1);
    expect(wav.readUInt32LE(24)).toBe(44_100);
    expect(wav.readUInt32LE(40)).toBe(6);
    expect(wav.readInt16LE(46)).toBe(32_767);
    expect(wav.readInt16LE(48)).toBe(-32_767);
  });

  it.each(Object.entries(SOUNDS))(
    'renders %s without clipping and with silent edges',
    (_name, s) => {
      const samples = render(s.duration, s.synth);
      const peak = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
      expect(peak).toBeLessThanOrEqual(1);
      expect(Math.abs(samples[0] ?? 1)).toBeLessThan(0.01);
      expect(Math.abs(samples[samples.length - 1] ?? 1)).toBeLessThan(0.01);
    },
  );
});
