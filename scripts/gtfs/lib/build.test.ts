import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateNetwork } from '../../../src/domain/network/validate';
import { createZip } from '../test-utils/zip';
import { IDFM_GTFS_SOURCE } from './attribution';
import { buildNetwork } from './build';
import { DEFAULT_MODES } from './modes';
import { openGtfsSource, type GtfsSource } from './source';

const MINI = join(__dirname, '../../../fixtures/gtfs-mini');
const GENERATED_AT = '2026-11-01T00:00:00.000Z';

async function buildFrom(source: GtfsSource, modes = DEFAULT_MODES) {
  try {
    return await buildNetwork(source, { modes, generatedAt: GENERATED_AT });
  } finally {
    await source.close();
  }
}

const station = (id: string, name: string, lat: number, lon: number) => ({
  id,
  name,
  position: { lat, lon },
});

describe('buildNetwork on the mini GTFS', () => {
  it('produces the expected network', async () => {
    const { network } = await buildFrom(await openGtfsSource(MINI));
    expect(network).toEqual({
      schemaVersion: 1,
      generatedAt: GENERATED_AT,
      source: { ...IDFM_GTFS_SOURCE, feedVersion: 'mini-1' },
      stations: {
        'IDFM:3001': station('IDFM:3001', 'Porte A', 48.82, 2.3),
        'IDFM:3002': station('IDFM:3002', 'Porte B', 48.821, 2.31),
        'IDFM:3101': station('IDFM:3101', 'Meaux', 48.95, 2.87),
        'IDFM:70001': station('IDFM:70001', 'Alpha', 48.85, 2.3),
        'IDFM:70002': station('IDFM:70002', 'Bravo', 48.851, 2.31),
        'IDFM:70003': station('IDFM:70003', 'Charlie', 48.852, 2.32),
        'IDFM:70004': station('IDFM:70004', 'Delta', 48.853, 2.33001),
        'IDFM:70010': station('IDFM:70010', 'Aéroport CDG', 49.00412, 2.57108),
        'IDFM:70011': station('IDFM:70011', 'Parc', 48.9, 2.5),
        'IDFM:70012': station('IDFM:70012', 'Mitry', 48.97, 2.62),
        'IDFM:70013': station('IDFM:70013', 'Gare du Nord', 48.88, 2.355),
        'IDFM:70014': station('IDFM:70014', 'Châtelet', 48.8616, 2.3471),
        'IDFM:70015': station('IDFM:70015', 'Robinson', 48.78, 2.28),
      },
      lines: [
        {
          id: 'IDFM:C01371',
          shortName: '1',
          longName: 'Métro mini',
          mode: 'metro',
          color: '#FFCD00',
          textColor: '#000000',
          patterns: [
            {
              id: 'IDFM:C01371:0:0',
              directionId: 0,
              headsign: 'Delta',
              stationIds: ['IDFM:70001', 'IDFM:70002', 'IDFM:70003', 'IDFM:70004'],
              segmentSeconds: [60, 90, 90],
              tripCount: 3,
            },
            {
              id: 'IDFM:C01371:1:0',
              directionId: 1,
              headsign: 'Alpha',
              stationIds: ['IDFM:70004', 'IDFM:70003', 'IDFM:70002', 'IDFM:70001'],
              segmentSeconds: [95, 85, 60],
              tripCount: 2,
            },
          ],
        },
        {
          id: 'IDFM:C01743',
          shortName: 'B',
          longName: 'RER mini, à branches',
          mode: 'rer',
          color: '#5291CE',
          textColor: '#FFFFFF',
          patterns: [
            {
              id: 'IDFM:C01743:0:0',
              directionId: 0,
              headsign: 'Robinson',
              stationIds: ['IDFM:70010', 'IDFM:70011', 'IDFM:70013', 'IDFM:70014', 'IDFM:70015'],
              segmentSeconds: [270, 360, 240, 960],
              tripCount: 2,
            },
            {
              id: 'IDFM:C01743:0:1',
              directionId: 0,
              headsign: 'Robinson',
              stationIds: ['IDFM:70010', 'IDFM:70013', 'IDFM:70015'],
              segmentSeconds: [600, 600],
              tripCount: 1,
            },
            {
              id: 'IDFM:C01743:0:2',
              directionId: 0,
              headsign: 'Robinson',
              stationIds: ['IDFM:70012', 'IDFM:70013', 'IDFM:70014', 'IDFM:70015'],
              segmentSeconds: [900, 240, 960],
              tripCount: 1,
            },
            {
              id: 'IDFM:C01743:1:0',
              directionId: 1,
              headsign: 'Aéroport CDG',
              stationIds: ['IDFM:70015', 'IDFM:70014', 'IDFM:70013', 'IDFM:70011', 'IDFM:70010'],
              segmentSeconds: [960, 240, 360, 240],
              tripCount: 1,
            },
          ],
        },
        {
          id: 'IDFM:C01739',
          shortName: 'P',
          longName: 'Transilien mini',
          mode: 'train',
          color: '#6E6E6E',
          textColor: '#FFFFFF',
          patterns: [
            {
              id: 'IDFM:C01739:0:0',
              directionId: 0,
              headsign: 'Meaux',
              stationIds: ['IDFM:70013', 'IDFM:3101'],
              segmentSeconds: [1500],
              tripCount: 1,
            },
          ],
        },
        {
          id: 'IDFM:C01389',
          shortName: 'T3a',
          longName: 'Tram mini',
          mode: 'tram',
          color: '#FA9ABA',
          textColor: '#000000',
          patterns: [
            {
              id: 'IDFM:C01389:0:0',
              directionId: 0,
              headsign: 'Porte B',
              stationIds: ['IDFM:3001', 'IDFM:3002'],
              segmentSeconds: [30],
              tripCount: 1,
            },
          ],
        },
      ],
    });
    expect(validateNetwork(network).ok).toBe(true);
  });

  it('reports what it read and ignored', async () => {
    const { stats } = await buildFrom(await openGtfsSource(MINI));
    expect(stats).toEqual({
      routesByMode: { metro: 1, rer: 1, train: 1, tram: 1, bus: 0 },
      ignoredRoutes: 2,
      selectedTrips: 13,
      stopTimeRows: 51,
      unknownStops: 0,
      aggregate: { shortTrips: 0, negativeSegments: 0, fallbackSegments: 0, clampedSegments: 1 },
    });
  });

  it('includes buses on demand', async () => {
    const { network } = await buildFrom(await openGtfsSource(MINI), ['bus']);
    expect(network.lines.map((l) => [l.shortName, l.mode])).toEqual([['42', 'bus']]);
    expect(Object.keys(network.stations)).toEqual(['IDFM:4001', 'IDFM:4002']);
    expect(network.lines[0]?.patterns[0]?.segmentSeconds).toEqual([300]);
  });

  it('gives the same result from a zip and is deterministic', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'somnibus-test-'));
    try {
      const files: Record<string, Buffer> = {};
      for (const name of await readdir(MINI)) files[name] = await readFile(join(MINI, name));
      const zipPath = join(dir, 'mini.zip');
      await writeFile(zipPath, createZip(files));
      const fromZip = await buildFrom(await openGtfsSource(zipPath));
      const fromDir = await buildFrom(await openGtfsSource(MINI));
      expect(JSON.stringify(fromZip.network)).toBe(JSON.stringify(fromDir.network));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  describe('with altered feeds', () => {
    let dir: string;
    beforeEach(async () => {
      dir = await mkdtemp(join(tmpdir(), 'somnibus-test-'));
    });
    afterEach(async () => {
      await rm(dir, { recursive: true, force: true });
    });

    async function feed(overrides: Record<string, string | null>) {
      for (const name of await readdir(MINI)) {
        if (name in overrides) continue;
        await writeFile(join(dir, name), await readFile(join(MINI, name)));
      }
      for (const [name, content] of Object.entries(overrides)) {
        if (content !== null) await writeFile(join(dir, name), content);
      }
      return openGtfsSource(dir);
    }

    it('fails when a required file is missing', async () => {
      await expect(buildFrom(await feed({ 'trips.txt': null }))).rejects.toThrow(
        'fichier GTFS obligatoire absent : trips.txt',
      );
    });

    it('works without feed_info.txt', async () => {
      const { network } = await buildFrom(await feed({ 'feed_info.txt': null }));
      expect(network.source).toEqual(IDFM_GTFS_SOURCE);
    });

    it('ignores an empty feed_version', async () => {
      const { network } = await buildFrom(
        await feed({ 'feed_info.txt': 'feed_publisher_name,feed_version\nX,\n' }),
      );
      expect(network.source.feedVersion).toBeUndefined();
    });

    it('refuses stop_times.txt not grouped by trip', async () => {
      const header = 'trip_id,arrival_time,departure_time,stop_id,stop_sequence\n';
      await expect(
        buildFrom(
          await feed({
            'stop_times.txt':
              header +
              'M0a,08:00:00,08:00:00,IDFM:1001,1\n' +
              'M0b,09:00:00,09:00:00,IDFM:1001,1\n' +
              'M0a,08:01:00,08:01:00,IDFM:1003,2\n',
          }),
        ),
      ).rejects.toThrow("stop_times.txt n'est pas groupé par trip_id (le voyage M0a");
    });

    it('drops a trip referencing an unknown stop and counts it', async () => {
      const header = 'trip_id,arrival_time,departure_time,stop_id,stop_sequence\n';
      const { network, stats } = await buildFrom(
        await feed({
          'stop_times.txt':
            header +
            'M0a,08:00:00,08:00:00,IDFM:1001,1\n' +
            'M0a,08:01:00,08:01:00,IDFM:404,2\n' +
            'M0b,09:00:00,09:00:00,IDFM:1001,1\n' +
            'M0b,09:01:00,09:01:00,IDFM:1003,2\n',
        }),
      );
      expect(stats.unknownStops).toBe(1);
      expect(network.lines[0]?.patterns.map((p) => p.tripCount)).toEqual([1]);
    });

    it('uses a stop as its own station when its parent is missing', async () => {
      const stops = (await readFile(join(MINI, 'stops.txt'), 'utf8')).replace(
        'IDFM:70014,Châtelet,48.8616,2.3471,1,\n',
        '',
      );
      const { network } = await buildFrom(await feed({ 'stops.txt': stops }));
      expect(network.stations['IDFM:2014']?.name).toBe('Châtelet quai');
    });

    it('falls back to the long name, then the id, for a line without short name', async () => {
      const routes =
        'route_id,route_short_name,route_long_name,route_type\n' +
        'IDFM:C01371,,Métro sans numéro,1\n' +
        'IDFM:C01743,,,2\n';
      const { network } = await buildFrom(await feed({ 'routes.txt': routes }));
      expect(network.lines.map((l) => [l.shortName, l.mode, l.color])).toEqual([
        ['Métro sans numéro', 'metro', '#6E6E6E'],
        ['IDFM:C01743', 'train', '#6E6E6E'],
      ]);
    });

    it('reports progress', async () => {
      const messages: string[] = [];
      const source = await openGtfsSource(MINI);
      await buildNetwork(source, {
        modes: DEFAULT_MODES,
        generatedAt: GENERATED_AT,
        onProgress: (m) => messages.push(m),
      });
      await source.close();
      expect(messages).toContain('stop_times.txt (lecture en flux)');
    });
  });
});
