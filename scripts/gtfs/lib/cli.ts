import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import type { TransitNetwork } from '../../../src/domain/network/types';
import { validateNetwork } from '../../../src/domain/network/validate';
import { buildNetwork, type BuildStats } from './build';
import { ALL_MODES, parseModes } from './modes';
import { openGtfsSource } from './source';

export interface CliIo {
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
  /** Horodatage ISO courant, injecté pour les tests. */
  readonly now: () => string;
}

export const USAGE = `Usage : npm run gtfs -- --input <zip|dossier|url> --out <fichier.json> [options]

Options :
  --modes <liste>        modes à inclure parmi ${ALL_MODES.join(',')} (défaut : metro,rer,train,tram)
  --generated-at <iso>   horodatage écrit dans le fichier (défaut : maintenant)
  --pretty               JSON indenté (plus lisible, environ deux fois plus gros)
  --help                 affiche cette aide`;

/** Point d'entrée testable du script ; renvoie le code de sortie du processus. */
export async function runCli(argv: readonly string[], io: CliIo): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: {
        input: { type: 'string' },
        out: { type: 'string' },
        modes: { type: 'string' },
        'generated-at': { type: 'string' },
        pretty: { type: 'boolean', default: false },
        help: { type: 'boolean', default: false },
      },
      strict: true,
    }));
  } catch (error) {
    io.err(`${(error as Error).message}\n\n${USAGE}`);
    return 2;
  }
  if (values.help) {
    io.out(USAGE);
    return 0;
  }
  if (!values.input || !values.out) {
    io.err(`--input et --out sont obligatoires.\n\n${USAGE}`);
    return 2;
  }
  const modes = parseModes(values.modes);
  if (!modes.ok) {
    io.err(modes.error);
    return 2;
  }

  const started = performance.now();
  let source;
  try {
    source = await openGtfsSource(values.input);
  } catch (error) {
    io.err(`Impossible d'ouvrir ${values.input} : ${(error as Error).message}`);
    return 1;
  }
  try {
    const { network, stats } = await buildNetwork(source, {
      modes: modes.value,
      generatedAt: values['generated-at'] ?? io.now(),
      onProgress: (message) => io.out(`… ${message}`),
    });
    const valid = validateNetwork(network);
    if (!valid.ok) {
      io.err(`Réseau invalide, rien n'est écrit :\n- ${valid.error.slice(0, 50).join('\n- ')}`);
      return 1;
    }
    const json = `${JSON.stringify(network, null, values.pretty ? 2 : undefined)}\n`;
    await mkdir(dirname(values.out), { recursive: true });
    await writeFile(values.out, json, 'utf8');
    const seconds = (performance.now() - started) / 1000;
    io.out(summary(values.out, Buffer.byteLength(json), network, stats, seconds));
    return 0;
  } catch (error) {
    io.err(`Échec : ${(error as Error).message}`);
    return 1;
  } finally {
    await source.close();
  }
}

function summary(
  out: string,
  bytes: number,
  network: TransitNetwork,
  stats: BuildStats,
  seconds: number,
): string {
  const perMode = ALL_MODES.filter((m) => stats.routesByMode[m] > 0)
    .map((m) => `${stats.routesByMode[m]} ${m}`)
    .join(', ');
  const patterns = network.lines.reduce((n, l) => n + l.patterns.length, 0);
  const a = stats.aggregate;
  const warnings = [
    stats.unknownStops > 0 && `${stats.unknownStops} arrêts inconnus (voyages ignorés)`,
    a.shortTrips > 0 && `${a.shortTrips} voyages à moins de deux gares`,
    a.negativeSegments > 0 && `${a.negativeSegments} écarts horaires négatifs ignorés`,
    a.fallbackSegments > 0 && `${a.fallbackSegments} segments sans horaire (60 s par défaut)`,
    a.clampedSegments > 0 && `${a.clampedSegments} segments ramenés à 30 s minimum`,
  ].filter(Boolean);
  return [
    `Réseau écrit dans ${out} (${formatBytes(bytes)}) en ${seconds.toFixed(1)} s`,
    `  lignes : ${network.lines.length} (${perMode || 'aucune'})`,
    `  dessertes : ${patterns}, gares : ${Object.keys(network.stations).length}`,
    `  stop_times lus : ${stats.stopTimeRows}, voyages retenus : ${stats.selectedTrips}, routes ignorées : ${stats.ignoredRoutes}`,
    ...(warnings.length > 0 ? [`  avertissements : ${warnings.join(' ; ')}`] : []),
  ].join('\n');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(2)} Mo`;
}
