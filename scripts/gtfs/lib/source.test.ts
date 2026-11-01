import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createZip } from '../test-utils/zip';
import { readCsv } from './csv';
import { openGtfsSource, type GtfsSource } from './source';

const MINI = join(__dirname, '../../../fixtures/gtfs-mini');

async function rows(source: GtfsSource, name: string) {
  const out = [];
  for await (const row of readCsv(await source.open(name))) out.push(row);
  return out;
}

describe('openGtfsSource', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'somnibus-test-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('reads a directory', async () => {
    const source = await openGtfsSource(MINI);
    expect(source.has('stops.txt')).toBe(true);
    expect(source.has('calendar.txt')).toBe(false);
    const agencies = await rows(source, 'agency.txt');
    expect(agencies.map((a) => a.agency_name)).toEqual(['RATP', 'SNCF']);
    await expect(source.open('calendar.txt')).rejects.toThrow('calendar.txt absent');
    await source.close();
  });

  it('reads a zip, including files nested in a folder, with BOM and CRLF', async () => {
    const zip = createZip({
      'gtfs/': '',
      'gtfs/routes.txt': '﻿route_id , route_short_name\r\nR1, 1 \r\n\r\nR2,"B, bis"\r\n',
    });
    const path = join(dir, 'feed.zip');
    await writeFile(path, zip);
    const source = await openGtfsSource(path);
    expect(source.has('routes.txt')).toBe(true);
    expect(await rows(source, 'routes.txt')).toEqual([
      { route_id: 'R1', route_short_name: '1' },
      { route_id: 'R2', route_short_name: 'B, bis' },
    ]);
    await expect(source.open('trips.txt')).rejects.toThrow('trips.txt absent');
    await source.close();
  });

  it('rejects a file that is not a zip', async () => {
    const path = join(dir, 'broken.zip');
    await writeFile(path, 'not a zip');
    await expect(openGtfsSource(path)).rejects.toThrow();
  });

  describe('from a URL', () => {
    let server: Server;
    let base: string;

    beforeAll(async () => {
      const zip = createZip({ 'agency.txt': await readFile(join(MINI, 'agency.txt')) });
      server = createServer((req, res) => {
        if (req.url === '/gtfs.zip') {
          res.writeHead(200, { 'content-type': 'application/zip' });
          res.end(zip);
        } else {
          res.writeHead(404);
          res.end();
        }
      });
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });
    afterAll(async () => {
      await new Promise((resolve) => server.close(resolve));
    });

    it('downloads the zip to a temporary file and removes it on close', async () => {
      const before = (await readdir(tmpdir())).filter((n) => n.startsWith('somnibus-gtfs-'));
      const source = await openGtfsSource(`${base}/gtfs.zip`);
      expect((await rows(source, 'agency.txt')).length).toBe(2);
      await source.close();
      const after = (await readdir(tmpdir())).filter((n) => n.startsWith('somnibus-gtfs-'));
      expect(after).toEqual(before);
    });

    it('reports an HTTP error', async () => {
      await expect(openGtfsSource(`${base}/missing.zip`)).rejects.toThrow(
        'téléchargement impossible (404',
      );
    });
  });
});
