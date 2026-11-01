import { createReadStream, createWriteStream } from 'node:fs';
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
}

const isUrl = (input: string) => /^https?:\/\//i.test(input);

export async function openGtfsSource(input: string): Promise<GtfsSource> {
  if (isUrl(input)) return openRemoteZip(input);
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
  };
}

function openZip(path: string): Promise<GtfsSource> {
  return new Promise((resolve, reject) => {
    yauzl.open(path, { lazyEntries: true, autoClose: false }, (openError, zip) => {
      if (openError) return reject(openError);
      const entries = new Map<string, yauzl.Entry>();
      zip.on('entry', (entry: yauzl.Entry) => {
        // Certains zips rangent les fichiers dans un sous-dossier : on indexe par nom de base.
        if (!entry.fileName.endsWith('/')) entries.set(basename(entry.fileName), entry);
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
        }),
      );
      zip.readEntry();
    });
  });
}

/** Télécharge le zip dans un dossier temporaire (en flux), puis le lit comme un zip local. */
async function openRemoteZip(url: string): Promise<GtfsSource> {
  const dir = await mkdtemp(join(tmpdir(), 'somnibus-gtfs-'));
  const file = join(dir, 'gtfs.zip');
  try {
    const response = await fetch(url);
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
        await zip.close();
        await rm(dir, { recursive: true, force: true });
      },
    };
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}
