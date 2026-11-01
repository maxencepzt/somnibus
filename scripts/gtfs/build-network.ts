/**
 * Génère le réseau Somnibus (network.json) à partir du GTFS d'Île-de-France Mobilités.
 * Usage : npm run gtfs -- --input <zip|dossier|url> --out <fichier.json> [--modes metro,rer,train,tram,bus]
 * Voir docs/DATA.md.
 */
import { runCli } from './lib/cli';

runCli(process.argv.slice(2), {
  out: (line) => process.stdout.write(`${line}\n`),
  err: (line) => process.stderr.write(`${line}\n`),
  now: () => new Date().toISOString(),
}).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(`${String(error)}\n`);
    process.exitCode = 1;
  },
);
