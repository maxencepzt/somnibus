import { createReadStream, createWriteStream, rmSync } from 'node:fs';
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import yauzl from 'yauzl';

/** Accès aux fichiers d'un flux GTFS, quel que soit son conteneur (dossier, zip local, URL). */
export interface GtfsSource {
  has(name: string): boolean;
  /** Ouvre un fichier en flux : rien n'est chargé entièrement en mémoire. */
  open(name: string): Promise<Readable>;
  close(): Promise<void>;
  /** Anomalies du conteneur (fichiers en double dans le zip…), à afficher dans le résumé. */
  readonly warnings: readonly string[];
}

export interface SourceOptions {
  /** Autorise une URL `http:` (refusée par défaut : le zip n'est pas signé). */
  readonly allowHttp?: boolean;
  /** Délai maximal du téléchargement complet, en millisecondes. */
  readonly timeoutMs?: number;
}

export const DEFAULT_DOWNLOAD_TIMEOUT_MS = 15 * 60 * 1000;

const isUrl = (input: string) => /^https?:\/\//i.test(input);

export async function openGtfsSource(
  input: string,
  options: SourceOptions = {},
): Promise<GtfsSource> {
  if (isUrl(input)) return openRemoteZip(input, options);
  const info = await stat(input);
  return info.isDirectory() ? openDirectory(input) : openZip(input);
}

async function openDirectory(dir: string): Promise<GtfsSource> {
  const names = new Set(await readdir(dir));
  return {
    has: (name) => names.has(name),
    open: async (name) => {
      if (!names.has(name)) throw new Error(`${name} absent de ${dir}`);
      return createReadStream(join(dir, name));
    },
    close: async () => undefined,
    warnings: [],
  };
}

const depth = (fileName: string) => fileName.split('/').length - 1;

function openZip(path: string): Promise<GtfsSource> {
  return new Promise((resolve, reject) => {
    yauzl.open(path, { lazyEntries: true, autoClose: false }, (openError, zip) => {
      if (openError) return reject(openError);
      const entries = new Map<string, yauzl.Entry>();
      const duplicates = new Map<string, string[]>();
      zip.on('entry', (entry: yauzl.Entry) => {
        if (!entry.fileName.endsWith('/')) {
          // Certains zips rangent les fichiers dans un sous-dossier : on indexe par nom de base,
          // et on retient l'entrée la moins profonde si un nom apparaît plusieurs fois.
          const name = basename(entry.fileName);
          const previous = entries.get(name);
          if (previous) {
            duplicates.set(name, [
              ...(duplicates.get(name) ?? [previous.fileName]),
              entry.fileName,
            ]);
          }
          if (!previous || depth(entry.fileName) < depth(previous.fileName)) {
            entries.set(name, entry);
          }
        }
        zip.readEntry();
      });
      zip.on('error', reject);
      zip.on('end', () =>
        resolve({
          has: (name) => entries.has(name),
          open: (name) =>
            new Promise((resolveStream, rejectStream) => {
              const entry = entries.get(name);
              if (!entry) return rejectStream(new Error(`${name} absent de ${path}`));
              zip.openReadStream(entry, (streamError, stream) =>
                streamError ? rejectStream(streamError) : resolveStream(stream),
              );
            }),
          close: async () => zip.close(),
          warnings: [...duplicates].map(
            ([name, paths]) =>
              `${name} présent ${paths.length} fois dans le zip (${paths.join(', ')}) : ${entries.get(name)?.fileName} retenu`,
          ),
        }),
      );
      zip.readEntry();
    });
  });
}

/**
 * Supprime `cleanup` si le processus reçoit SIGINT ou SIGTERM (Ctrl-C pendant un téléchargement),
 * puis laisse le signal terminer le processus. Renvoie la fonction qui retire ces gestionnaires.
 */
export function cleanupOnSignal(cleanup: () => void): () => void {
  const signals = ['SIGINT', 'SIGTERM'] as const;
  const handler = (signal: NodeJS.Signals) => {
    unregister();
    cleanup();
    process.kill(process.pid, signal);
  };
  const unregister = () => signals.forEach((s) => process.off(s, handler));
  signals.forEach((s) => process.once(s, handler));
  return unregister;
}

/** Télécharge le zip dans un dossier temporaire (en flux), puis le lit comme un zip local. */
async function openRemoteZip(url: string, options: SourceOptions): Promise<GtfsSource> {
  if (/^http:/i.test(url) && !options.allowHttp) {
    throw new Error(`URL non chiffrée refusée (${url}) : utilise https, ou --allow-http`);
  }
  const timeoutMs = options.timeoutMs ?? DEFAULT_DOWNLOAD_TIMEOUT_MS;
  const dir = await mkdtemp(join(tmpdir(), 'somnibus-gtfs-'));
  const removeDir = () => rmSync(dir, { recursive: true, force: true });
  const unregister = cleanupOnSignal(removeDir);
  const file = join(dir, 'gtfs.zip');
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok || !response.body) {
      throw new Error(`téléchargement impossible (${response.status} ${response.statusText})`);
    }
    await pipeline(
      Readable.fromWeb(response.body as WebReadableStream<Uint8Array>),
      createWriteStream(file),
    );
    const zip = await openZip(file);
    return {
      ...zip,
      close: async () => {
        unregister();
        await zip.close();
        await rm(dir, { recursive: true, force: true });
      },
    };
  } catch (error) {
    unregister();
    removeDir();
    if ((error as { name?: unknown } | null)?.name === 'TimeoutError') {
      throw new Error(`téléchargement interrompu après ${Math.round(timeoutMs / 1000)} s`);
    }
    throw error;
  }
}
