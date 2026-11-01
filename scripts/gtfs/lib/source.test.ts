import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createZip } from '../test-utils/zip';
import { readCsv } from './csv';
import { cleanupOnSignal, openGtfsSource, type GtfsSource } from './source';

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
    expect(source.warnings).toEqual([]);
    const agencies = await rows(source, 'agency.txt');
    expect(agencies.map((a) => a.agency_name)).toEqual(['RATP', 'SNCF']);
    await expect(source.open('calendar.txt')).rejects.toThrow('calendar.txt absent');
    await source.close();
  });

  it('prefers the shallowest entry when a file appears twice in the zip', async () => {
    const path = join(dir, 'dup.zip');
    await writeFile(
      path,
      createZip({
        'old/agency.txt': 'agency_name\nAncienne\n',
        'agency.txt': 'agency_name\nRacine\n',
        'new/deeper/agency.txt': 'agency_name\nProfonde\n',
      }),
    );
    const source = await openGtfsSource(path);
    expect((await rows(source, 'agency.txt')).map((r) => r.agency_name)).toEqual(['Racine']);
    expect(source.warnings).toEqual([
      'agency.txt présent 3 fois dans le zip (old/agency.txt, agency.txt, new/deeper/agency.txt) : agency.txt retenu',
    ]);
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
        if (req.url === '/slow.zip') return; // ne répond jamais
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
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    });

    const tempDirs = async () =>
      (await readdir(tmpdir())).filter((n) => n.startsWith('somnibus-gtfs-'));

    it('refuses plain http unless allowed', async () => {
      await expect(openGtfsSource(`${base}/gtfs.zip`)).rejects.toThrow('URL non chiffrée refusée');
    });

    it('downloads the zip to a temporary file and removes it on close', async () => {
      const before = await tempDirs();
      const signalListeners = process.listenerCount('SIGINT');
      const source = await openGtfsSource(`${base}/gtfs.zip`, { allowHttp: true });
      expect(process.listenerCount('SIGINT')).toBe(signalListeners + 1);
      expect((await rows(source, 'agency.txt')).length).toBe(2);
      await source.close();
      expect(process.listenerCount('SIGINT')).toBe(signalListeners);
      expect(await tempDirs()).toEqual(before);
    });

    it('reports an HTTP error and cleans up', async () => {
      const before = await tempDirs();
      await expect(openGtfsSource(`${base}/missing.zip`, { allowHttp: true })).rejects.toThrow(
        'téléchargement impossible (404',
      );
      expect(await tempDirs()).toEqual(before);
    });

    it('gives up after the timeout', async () => {
      const before = await tempDirs();
      await expect(
        openGtfsSource(`${base}/slow.zip`, { allowHttp: true, timeoutMs: 100 }),
      ).rejects.toThrow('téléchargement interrompu après 0 s');
      expect(await tempDirs()).toEqual(before);
    });
  });

  describe('cleanupOnSignal', () => {
    it('registers SIGINT and SIGTERM handlers until unregistered', () => {
      const before = [process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')];
      const cleanup = jest.fn();
      const unregister = cleanupOnSignal(cleanup);
      expect(process.listenerCount('SIGINT')).toBe((before[0] ?? 0) + 1);
      expect(process.listenerCount('SIGTERM')).toBe((before[1] ?? 0) + 1);
      unregister();
      expect([process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')]).toEqual(before);
      expect(cleanup).not.toHaveBeenCalled();
    });

    it('cleans up then re-raises the signal', () => {
      const kill = jest.spyOn(process, 'kill').mockImplementation(() => true);
      const cleanup = jest.fn();
      cleanupOnSignal(cleanup);
      const before = process.listenerCount('SIGTERM');
      process.emit('SIGTERM', 'SIGTERM');
      expect(cleanup).toHaveBeenCalledTimes(1);
      expect(kill).toHaveBeenCalledWith(process.pid, 'SIGTERM');
      expect(process.listenerCount('SIGTERM')).toBe(before - 1);
      kill.mockRestore();
    });
  });
});
