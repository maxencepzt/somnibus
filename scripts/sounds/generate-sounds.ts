/**
 * Génère les sons d'alarme embarqués (WAV PCM 16 bits mono 44,1 kHz) par synthèse.
 * Aucun fichier tiers : pas de question de licence. Usage : npx tsx scripts/sounds/generate-sounds.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SAMPLE_RATE = 44_100;

type Synth = (t: number) => number;

export function encodeWav(samples: Float32Array): Buffer {
  const dataSize = samples.length * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);
  samples.forEach((s, i) => {
    const clamped = Math.max(-1, Math.min(1, s));
    buffer.writeInt16LE(Math.round(clamped * 32_767), 44 + i * 2);
  });
  return buffer;
}

export function render(durationSeconds: number, synth: Synth): Float32Array {
  const samples = new Float32Array(Math.round(durationSeconds * SAMPLE_RATE));
  for (let i = 0; i < samples.length; i += 1) {
    samples[i] = synth(i / SAMPLE_RATE);
  }
  return samples;
}

const sine = (freq: number, t: number) => Math.sin(2 * Math.PI * freq * t);

/** Fondu de 10 ms aux extrémités pour une boucle sans clic. */
const edges = (t: number, duration: number) => Math.min(1, t / 0.01, (duration - t) / 0.01);

/** Deux notes de cloche douces (sol5, ré6) avec harmoniques et décroissance exponentielle. Boucle de 2 s. */
const gentleChime: Synth = (t) => {
  const note = (start: number, freq: number) => {
    const u = t - start;
    if (u < 0) return 0;
    const env = Math.exp(-u * 3.2);
    return env * (sine(freq, u) + 0.4 * sine(freq * 2.01, u) + 0.15 * sine(freq * 3.02, u));
  };
  return 0.45 * (note(0, 784) + note(0.45, 1175)) * edges(t, 2);
};

/** Bip-bip classique de réveil (880 Hz), 4 bips puis silence. Boucle de 1 s. */
const classicAlarm: Synth = (t) => {
  const inBeep = [0, 0.15, 0.3, 0.45].some((s) => t >= s && t < s + 0.09);
  return inBeep ? 0.7 * (sine(880, t) + 0.3 * sine(1760, t)) * edges(t, 1) : 0;
};

/** Balayage montant 400 → 1200 Hz, plus insistant. Boucle de 1,5 s. */
const risingTone: Synth = (t) => {
  const duration = 1.5;
  const f0 = 400;
  const f1 = 1200;
  const phase = 2 * Math.PI * (f0 * t + ((f1 - f0) * t * t) / (2 * duration));
  return 0.6 * Math.sin(phase) * edges(t, duration);
};

/** Silence, pour le pilote de vibration AlarmKit « quasi muet ». */
const silence: Synth = () => 0;

export const SOUNDS: Record<string, { duration: number; synth: Synth }> = {
  gentleChime: { duration: 2, synth: gentleChime },
  classicAlarm: { duration: 1, synth: classicAlarm },
  risingTone: { duration: 1.5, synth: risingTone },
  silence: { duration: 1, synth: silence },
};

function main(outDir: string): void {
  mkdirSync(outDir, { recursive: true });
  for (const [name, { duration, synth }] of Object.entries(SOUNDS)) {
    const file = join(outDir, `${name}.wav`);
    writeFileSync(file, encodeWav(render(duration, synth)));
    console.warn(`écrit ${file}`);
  }
}

if (require.main === module) {
  main(process.argv[2] ?? join(__dirname, '..', '..', 'assets', 'sounds'));
}
