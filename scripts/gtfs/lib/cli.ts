import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import type { TransitNetwork } from '../../../src/domain/network/types';
import { validateNetwork } from '../../../src/domain/network/validate';
import { DEFAULT_MIN_TRIPS } from './aggregate';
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
  --min-trips <n>        écarte les dessertes de moins de n voyages, sauf la plus fréquente
                         de chaque sens (défaut : ${DEFAULT_MIN_TRIPS})
  --unsorted             lit stop_times.txt en mémoire au lieu de le supposer groupé par trip_id
                         (automatique s'il ne l'est pas)
  --allow-http           accepte une URL http: (refusée par défaut)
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
        'min-trips': { type: 'string' },
        unsorted: { type: 'boolean', default: false },
        'allow-http': { type: 'boolean', default: false },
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
  const minTrips =
    values['min-trips'] === undefined ? DEFAULT_MIN_TRIPS : Number(values['min-trips']);
  if (!Number.isInteger(minTrips) || minTrips < 1) {
    io.err(`--min-trips : entier >= 1 attendu, reçu "${values['min-trips']}"`);
    return 2;
  }

  const started = performance.now();
  let source;
  try {
    source = await openGtfsSource(values.input, { allowHttp: values['allow-http'] });
  } catch (error) {
    io.err(`Impossible d'ouvrir ${values.input} : ${(error as Error).message}`);
    return 1;
  }
  try {
    const { network, stats } = await buildNetwork(source, {
      modes: modes.value,
      generatedAt: values['generated-at'] ?? io.now(),
      minTrips,
      unsorted: values.unsorted,
      onProgress: (message) => io.out(`… ${message}`),
    });
    const valid = validateNetwork(network);
    if (!valid.ok) {
      io.err(`Réseau invalide, rien n'est écrit :\n- ${valid.error.slice(0, 50).join('\n- ')}`);
      return 1;
    }
    const json = `${JSON.stringify(network, null, values.pretty ? 2 : undefined)}\n`;
    await writeAtomically(values.out, json);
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

/** Écrit dans un fichier temporaire voisin puis le renomme : jamais de network.json à moitié écrit. */
export async function writeAtomically(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  try {
    await writeFile(tmp, content, 'utf8');
    await rename(tmp, path);
  } catch (error) {
    await rm(tmp, { force: true });
    throw error;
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
  const d = stats.droppedTrips;
  const malformed = Object.entries(stats.malformedRows).map(([f, n]) => `${f} : ${n}`);
  const warnings = [
    ...stats.sourceWarnings,
    stats.stopTimesUnsorted && "stop_times.txt n'était pas groupé par trip_id (lu en mémoire)",
    malformed.length > 0 && `lignes au nombre de colonnes incorrect (${malformed.join(', ')})`,
    d.unknownStop > 0 && `${d.unknownStop} voyages écartés : arrêt inconnu ou sans coordonnées`,
    d.badSequence > 0 && `${d.badSequence} voyages écartés : stop_sequence absent ou invalide`,
    a.shortTrips > 0 && `${a.shortTrips} voyages écartés : moins de deux gares`,
    a.loopTrips > 0 && `${a.loopTrips} voyages écartés : boucle (gare desservie deux fois)`,
    d.withoutStopTimes > 0 && `${d.withoutStopTimes} voyages sans horaires dans stop_times.txt`,
    a.longSegmentPatterns > 0 &&
      `${a.longSegmentPatterns} dessertes écartées : segment de plus de 2 h`,
    a.longObservations > 0 && `${a.longObservations} écarts de plus de 2 h ignorés`,
    a.negativeSegments > 0 && `${a.negativeSegments} écarts horaires négatifs ignorés`,
    a.fallbackSegments > 0 && `${a.fallbackSegments} segments sans horaire (60 s par défaut)`,
    a.clampedSegments > 0 && `${a.clampedSegments} segments ramenés à 30 s minimum`,
    stats.stationsWithQuayPosition > 0 &&
      `${stats.stationsWithQuayPosition} gares sans coordonnées placées sur un quai`,
  ].filter(Boolean);
  return [
    `Réseau écrit dans ${out} (${formatBytes(bytes)}) en ${seconds.toFixed(1)} s`,
    `  lignes : ${network.lines.length} (${perMode || 'aucune'})`,
    `  dessertes : ${patterns}, gares : ${Object.keys(network.stations).length}`,
    `  stop_times lus : ${stats.stopTimeRows} lignes (dont ${stats.passThroughRows} passages sans arrêt ignorés)`,
    `  voyages : ${stats.selectedTrips} sur les lignes retenues, ${a.aggregatedTrips} agrégés en dessertes ; routes ignorées : ${stats.ignoredRoutes}`,
    `  dessertes rares écartées (--min-trips) : ${a.rarePatterns} (${a.rarePatternTrips} voyages)`,
    `  girouettes remplacées par le terminus : ${a.terminusHeadsigns}`,
    ...(warnings.length > 0 ? [`  avertissements :\n    - ${warnings.join('\n    - ')}`] : []),
  ].join('\n');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(2)} Mo`;
}
