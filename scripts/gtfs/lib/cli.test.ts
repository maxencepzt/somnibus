import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateNetwork } from '../../../src/domain/network/validate';
import { formatBytes, runCli, USAGE, writeAtomically } from './cli';

const MINI = join(__dirname, '../../../fixtures/gtfs-mini');

describe('runCli', () => {
  let dir: string;
  let out: string[];
  let err: string[];
  const io = {
    out: (line: string) => out.push(line),
    err: (line: string) => err.push(line),
    now: () => '2026-11-01T08:00:00.000Z',
  };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'somnibus-cli-'));
    out = [];
    err = [];
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('writes a valid compact network and prints a summary', async () => {
    const file = join(dir, 'nested', 'network.json');
    expect(await runCli(['--input', MINI, '--out', file], io)).toBe(0);
    const text = await readFile(file, 'utf8');
    expect(text.split('\n')).toHaveLength(2);
    const network: unknown = JSON.parse(text);
    expect(validateNetwork(network).ok).toBe(true);
    expect(network).toMatchObject({ generatedAt: '2026-11-01T08:00:00.000Z' });
    const summary = out.at(-1) ?? '';
    expect(summary).toContain(`Réseau écrit dans ${file}`);
    expect(summary).toContain('lignes : 4 (1 metro, 1 rer, 1 train, 1 tram)');
    expect(summary).toContain('dessertes : 6, gares : 12');
    expect(summary).toContain('stop_times lus : 59 lignes (dont 1 passages sans arrêt ignorés)');
    expect(summary).toContain('voyages : 16 sur les lignes retenues, 13 agrégés en dessertes');
    expect(summary).toContain('dessertes rares écartées (--min-trips) : 2 (2 voyages)');
    expect(summary).toContain('- 1 voyages écartés : boucle (gare desservie deux fois)');
    expect(summary).toContain('- 1 voyages écartés : stop_sequence absent ou invalide');
    expect(summary).toContain('- 1 gares sans coordonnées placées sur un quai');
    expect(err).toEqual([]);
    expect(await readdir(join(dir, 'nested'))).toEqual(['network.json']);
  });

  it('honours --modes, --generated-at and --pretty', async () => {
    const file = join(dir, 'bus.json');
    const code = await runCli(
      [
        '--input',
        MINI,
        '--out',
        file,
        '--modes',
        'bus',
        '--generated-at',
        '2020-01-01T00:00:00Z',
        '--pretty',
      ],
      io,
    );
    expect(code).toBe(0);
    const text = await readFile(file, 'utf8');
    expect(text).toContain('\n  "schemaVersion": 1');
    expect(JSON.parse(text)).toMatchObject({
      generatedAt: '2020-01-01T00:00:00Z',
      lines: [{ mode: 'bus' }],
    });
  });

  it('prints the usage with --help', async () => {
    expect(await runCli(['--help'], io)).toBe(0);
    expect(out).toEqual([USAGE]);
  });

  it.each([
    [[], '--input et --out sont obligatoires.'],
    [['--input', MINI], '--input et --out sont obligatoires.'],
    [['--bogus'], "Unknown option '--bogus'"],
    [['--input', MINI, '--out', 'x.json', '--modes', 'ferry'], 'mode inconnu "ferry"'],
    [['--input', MINI, '--out', 'x.json', '--min-trips', '0'], '--min-trips : entier >= 1'],
    [['--input', MINI, '--out', 'x.json', '--min-trips', 'deux'], '--min-trips : entier >= 1'],
  ])('rejects bad arguments %p', async (args, message) => {
    expect(await runCli(args, io)).toBe(2);
    expect(err.join('\n')).toContain(message);
  });

  it('refuses a plain http URL without --allow-http', async () => {
    expect(
      await runCli(['--input', 'http://127.0.0.1:9/gtfs.zip', '--out', join(dir, 'x.json')], io),
    ).toBe(1);
    expect(err[0]).toContain('URL non chiffrée refusée');
  });

  it('fails cleanly on a missing input', async () => {
    expect(await runCli(['--input', join(dir, 'none.zip'), '--out', join(dir, 'x.json')], io)).toBe(
      1,
    );
    expect(err[0]).toContain("Impossible d'ouvrir");
  });

  it('fails cleanly when the build fails', async () => {
    expect(await runCli(['--input', dir, '--out', join(dir, 'x.json')], io)).toBe(1);
    expect(err[0]).toBe('Échec : fichier GTFS obligatoire absent : routes.txt');
  });

  it('refuses to write an invalid network', async () => {
    const file = join(dir, 'invalid.json');
    expect(await runCli(['--input', MINI, '--out', file, '--generated-at', 'hier'], io)).toBe(1);
    expect(err[0]).toContain("Réseau invalide, rien n'est écrit");
    await expect(readFile(file)).rejects.toThrow();
  });
});

describe('writeAtomically', () => {
  it('leaves no temporary file behind when the rename fails', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'somnibus-atomic-'));
    try {
      const target = join(dir, 'network.json');
      await mkdir(target); // un dossier à la place du fichier : rename échoue
      await expect(writeAtomically(target, '{}')).rejects.toThrow();
      expect(await readdir(dir)).toEqual(['network.json']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('formatBytes', () => {
  it.each([
    [512, '512 o'],
    [2048, '2.0 Ko'],
    [3 * 1024 * 1024, '3.00 Mo'],
  ])('formats %p', (bytes, text) => {
    expect(formatBytes(bytes)).toBe(text);
  });
});
