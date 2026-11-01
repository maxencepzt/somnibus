import { MAX_SEGMENT_SECONDS, validateNetwork } from './validate';

const validNetwork = () => ({
  schemaVersion: 1,
  generatedAt: '2026-11-01T12:00:00.000Z',
  source: {
    name: 'test',
    license: 'ODbL',
    licenseUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
    url: 'https://example.org/gtfs.zip',
    attribution: 'Île-de-France Mobilités',
  },
  stations: {
    'IDFM:1': { id: 'IDFM:1', name: 'A', position: { lat: 48.85, lon: 2.35 } },
    'IDFM:2': { id: 'IDFM:2', name: 'B', position: { lat: 48.86, lon: 2.36 } },
    'IDFM:3': { id: 'IDFM:3', name: 'C', position: { lat: 48.87, lon: 2.37 } },
  },
  lines: [
    {
      id: 'IDFM:C01371',
      shortName: '1',
      longName: 'La Défense - Château de Vincennes',
      mode: 'metro',
      color: '#FFCD00',
      textColor: '#000000',
      patterns: [
        {
          id: 'IDFM:C01371:0:0',
          directionId: 0,
          headsign: 'C',
          stationIds: ['IDFM:1', 'IDFM:2', 'IDFM:3'],
          segmentSeconds: [60, 90],
          tripCount: 12,
        },
      ],
    },
  ],
});

type Mutable = ReturnType<typeof validNetwork> & Record<string, unknown>;

const errorsOf = (mutate: (n: Mutable) => void): string[] => {
  const n = validNetwork() as Mutable;
  mutate(n);
  const result = validateNetwork(n);
  if (result.ok) throw new Error('expected validation to fail');
  return result.error;
};

const firstPattern = (n: Mutable) => {
  const p = n.lines[0]?.patterns[0];
  if (!p) throw new Error('fixture without pattern');
  return p as Record<string, unknown>;
};

const firstLine = (n: Mutable) => n.lines[0] as unknown as Record<string, unknown>;

const typedLine = (n: Mutable) => {
  const line = n.lines[0];
  if (!line) throw new Error('fixture without line');
  return line;
};

describe('validateNetwork', () => {
  it('accepts a valid network and returns it typed', () => {
    const input = validNetwork();
    const result = validateNetwork(input);
    expect(result).toEqual({ ok: true, value: input });
  });

  it('accepts an optional feedVersion string', () => {
    const input = validNetwork();
    const result = validateNetwork({ ...input, source: { ...input.source, feedVersion: '2026' } });
    expect(result.ok).toBe(true);
  });

  it.each([null, 42, 'network', []])('rejects a non-object root (%p)', (input) => {
    expect(validateNetwork(input)).toEqual({
      ok: false,
      error: ['racine : un objet est attendu'],
    });
  });

  it('rejects an unknown schemaVersion', () => {
    expect(errorsOf((n) => (n.schemaVersion = 2 as never))).toEqual([
      'schemaVersion : 1 attendu, reçu 2',
    ]);
  });

  it('rejects an empty or malformed generatedAt', () => {
    expect(errorsOf((n) => (n.generatedAt = 'hier'))).toEqual([
      'generatedAt : date ISO 8601 attendue, reçu "hier"',
    ]);
  });

  it('requires every source field', () => {
    const errors = errorsOf((n) => {
      n.source = { name: '', license: 'ODbL' } as never;
    });
    expect(errors).toEqual([
      'source.name : chaîne non vide attendue',
      'source.licenseUrl : chaîne non vide attendue',
      'source.url : chaîne non vide attendue',
      'source.attribution : chaîne non vide attendue',
    ]);
  });

  it('rejects a non-string feedVersion', () => {
    expect(errorsOf((n) => ((n.source as Record<string, unknown>).feedVersion = 3))).toEqual([
      'source.feedVersion : chaîne attendue',
    ]);
  });

  it('rejects a missing source block', () => {
    expect(errorsOf((n) => delete (n as Partial<Mutable>).source)).toEqual([
      'source : un objet est attendu',
    ]);
  });

  it('rejects stations that are not a record', () => {
    expect(errorsOf((n) => (n.stations = [] as never))).toContain(
      'stations : un objet est attendu',
    );
  });

  it('rejects a station whose id differs from its key', () => {
    const errors = errorsOf((n) => {
      n.stations['IDFM:1'] = { ...n.stations['IDFM:1'], id: 'IDFM:9' };
    });
    expect(errors).toEqual(['stations["IDFM:1"].id : doit valoir "IDFM:1", reçu "IDFM:9"']);
  });

  it('rejects a station without a name or with invalid coordinates', () => {
    const errors = errorsOf((n) => {
      const stations = n.stations as Record<string, unknown>;
      stations['IDFM:1'] = { id: 'IDFM:1', name: '', position: { lat: 91, lon: Number.NaN } };
      stations['IDFM:2'] = { id: 'IDFM:2', name: 'B' };
      stations['IDFM:3'] = 'C';
    });
    expect(errors).toEqual([
      'stations["IDFM:1"].name : chaîne non vide attendue',
      'stations["IDFM:1"].position.lat : nombre entre -90 et 90 attendu, reçu 91',
      'stations["IDFM:1"].position.lon : nombre entre -180 et 180 attendu, reçu NaN',
      'stations["IDFM:2"].position : un objet est attendu',
      'stations["IDFM:3"] : un objet est attendu',
    ]);
  });

  it('rejects lines that are not an array', () => {
    expect(errorsOf((n) => (n.lines = {} as never))).toEqual(['lines : un tableau est attendu']);
  });

  it('rejects a line that is not an object', () => {
    expect(errorsOf((n) => (n.lines = [null] as never))).toEqual([
      'lines[0] : un objet est attendu',
    ]);
  });

  it('rejects duplicate line ids', () => {
    const errors = errorsOf((n) => {
      const line = typedLine(n);
      const pattern = { ...firstPattern(n), id: 'other' } as (typeof line.patterns)[number];
      n.lines = [line, { ...line, patterns: [pattern] }];
    });
    expect(errors).toEqual(['lines[1].id : identifiant de ligne en double "IDFM:C01371"']);
  });

  it('checks line fields, mode and colors', () => {
    const errors = errorsOf((n) => {
      const line = firstLine(n);
      line.id = '';
      line.shortName = 4;
      line.longName = undefined;
      line.mode = 'ferry';
      line.color = 'FFCD00';
      line.textColor = '#fff';
    });
    expect(errors).toEqual([
      'lines[0].id : chaîne non vide attendue',
      'lines[0].shortName : chaîne attendue',
      'lines[0].longName : chaîne attendue',
      'lines[0].mode : un de metro, rer, train, tram, bus attendu, reçu "ferry"',
      'lines[0].color : couleur "#RRGGBB" attendue, reçu "FFCD00"',
      'lines[0].textColor : couleur "#RRGGBB" attendue, reçu "#fff"',
    ]);
  });

  it('requires at least one pattern per line', () => {
    expect(errorsOf((n) => (firstLine(n).patterns = []))).toEqual([
      'lines[0].patterns : au moins une desserte attendue',
    ]);
    expect(errorsOf((n) => (firstLine(n).patterns = 'x'))).toEqual([
      'lines[0].patterns : un tableau est attendu',
    ]);
  });

  it('rejects a pattern that is not an object', () => {
    expect(errorsOf((n) => (firstLine(n).patterns = [7]))).toEqual([
      'lines[0].patterns[0] : un objet est attendu',
    ]);
  });

  it('rejects duplicate pattern ids across the network', () => {
    const errors = errorsOf((n) => {
      const line = typedLine(n);
      n.lines = [line, { ...line, id: 'IDFM:C01372' }];
    });
    expect(errors).toEqual([
      'lines[1].patterns[0].id : identifiant de desserte en double "IDFM:C01371:0:0"',
    ]);
  });

  it('checks pattern scalar fields', () => {
    const errors = errorsOf((n) => {
      const p = firstPattern(n);
      p.id = '';
      p.directionId = 2;
      p.headsign = null;
      p.tripCount = 0;
    });
    expect(errors).toEqual([
      'lines[0].patterns[0].id : chaîne non vide attendue',
      'lines[0].patterns[0].directionId : 0 ou 1 attendu, reçu 2',
      'lines[0].patterns[0].headsign : chaîne attendue',
      'lines[0].patterns[0].tripCount : entier >= 1 attendu, reçu 0',
    ]);
  });

  it('requires at least two stations, all known', () => {
    expect(errorsOf((n) => (firstPattern(n).stationIds = 'IDFM:1'))).toEqual([
      'lines[0].patterns[0].stationIds : un tableau est attendu',
    ]);
    expect(
      errorsOf((n) => {
        firstPattern(n).stationIds = ['IDFM:1'];
        firstPattern(n).segmentSeconds = [];
      }),
    ).toEqual(['lines[0].patterns[0].stationIds : au moins 2 stations attendues, reçu 1']);
    expect(errorsOf((n) => (firstPattern(n).stationIds = ['IDFM:1', 'IDFM:404', 5]))).toEqual([
      'lines[0].patterns[0].stationIds[1] : station inconnue "IDFM:404"',
      'lines[0].patterns[0].stationIds[2] : identifiant de station (chaîne) attendu',
    ]);
  });

  it('rejects a station served twice in a pattern, consecutive or not (loops)', () => {
    expect(errorsOf((n) => (firstPattern(n).stationIds = ['IDFM:1', 'IDFM:1', 'IDFM:2']))).toEqual([
      'lines[0].patterns[0].stationIds[1] : station déjà desservie à l’index 0 "IDFM:1"',
    ]);
    expect(errorsOf((n) => (firstPattern(n).stationIds = ['IDFM:1', 'IDFM:2', 'IDFM:1']))).toEqual([
      'lines[0].patterns[0].stationIds[2] : station déjà desservie à l’index 0 "IDFM:1"',
    ]);
  });

  it('requires at least one line and one station', () => {
    expect(
      errorsOf((n) => {
        n.lines = [];
        n.stations = {} as never;
      }),
    ).toEqual(['stations : au moins une gare attendue', 'lines : au moins une ligne attendue']);
  });

  it('requires one positive segment time per pair of consecutive stations', () => {
    expect(errorsOf((n) => (firstPattern(n).segmentSeconds = [60]))).toEqual([
      'lines[0].patterns[0].segmentSeconds : longueur 2 attendue (stationIds.length - 1), reçu 1',
    ]);
    expect(errorsOf((n) => (firstPattern(n).segmentSeconds = [0, Infinity]))).toEqual([
      'lines[0].patterns[0].segmentSeconds[0] : durée > 0 et <= 7200 s attendue, reçu 0',
      'lines[0].patterns[0].segmentSeconds[1] : durée > 0 et <= 7200 s attendue, reçu Infinity',
    ]);
    expect(errorsOf((n) => (firstPattern(n).segmentSeconds = [7200, 7201]))).toEqual([
      'lines[0].patterns[0].segmentSeconds[1] : durée > 0 et <= 7200 s attendue, reçu 7201',
    ]);
    expect(MAX_SEGMENT_SECONDS).toBe(7200);
    expect(errorsOf((n) => (firstPattern(n).segmentSeconds = null))).toEqual([
      'lines[0].patterns[0].segmentSeconds : un tableau est attendu',
    ]);
  });

  it('accumulates errors from several places', () => {
    const errors = errorsOf((n) => {
      n.schemaVersion = 0 as never;
      firstLine(n).color = 'red';
    });
    expect(errors).toHaveLength(2);
  });
});
