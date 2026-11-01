import fixture from '../../../fixtures/network.fixture.json';
import type { TransitNetwork } from './types';
import { validateNetwork } from './validate';

const load = (): TransitNetwork => {
  const result = validateNetwork(fixture);
  if (!result.ok) throw new Error(result.error.join('\n'));
  return result.value;
};

const names = (network: TransitNetwork, ids: readonly string[]) =>
  ids.map((id) => network.stations[id]?.name);

describe('fixtures/network.fixture.json', () => {
  it('passes validateNetwork', () => {
    expect(validateNetwork(fixture)).toEqual({ ok: true, value: fixture });
  });

  it('is marked as the demo network, under the stations dataset licence', () => {
    const { source } = load();
    expect(source.feedVersion).toBe('demo-fixture-1');
    expect(source.license).toBe('Licence Ouverte 2.0');
    expect(source.name).toContain('Référentiel des lignes');
  });

  it('uses real IDFM stop place ids and says where its stations come from', () => {
    const network = load();
    expect(network.source.name).toContain('Gares et stations du réseau ferré');
    expect(Object.keys(network.stations)).toHaveLength(72);
    expect(network.stations['IDFM:71517']).toEqual({
      id: 'IDFM:71517',
      name: 'La Défense',
      position: { lat: 48.89219, lon: 2.23702 },
    });
  });

  it('contains the complete metro line 1 in both directions', () => {
    const network = load();
    const m1 = network.lines.find((l) => l.shortName === '1');
    expect(m1).toMatchObject({ mode: 'metro', color: '#FFBE00', textColor: '#000000' });
    const [east, west] = m1?.patterns ?? [];
    expect(east?.stationIds).toHaveLength(25);
    const eastNames = names(network, east?.stationIds ?? []);
    expect(eastNames[0]).toBe('La Défense');
    expect(eastNames.at(-1)).toBe('Château de Vincennes');
    expect(west?.stationIds).toEqual([...(east?.stationIds ?? [])].reverse());
    for (const s of [...(east?.segmentSeconds ?? []), ...(west?.segmentSeconds ?? [])]) {
      expect(s).toBeGreaterThanOrEqual(60);
      expect(s).toBeLessThanOrEqual(120);
    }
  });

  it('contains the RER B with its four branches and a skip-stop mission', () => {
    const network = load();
    const b = network.lines.find((l) => l.shortName === 'B');
    expect(b).toMatchObject({ mode: 'rer', color: '#5091CB', textColor: '#FFFFFF' });
    const south = (b?.patterns ?? []).filter((p) => p.directionId === 0);
    const ends = south.map((p) =>
      names(network, [p.stationIds[0] ?? '', p.stationIds.at(-1) ?? '']),
    );
    expect(ends).toEqual([
      ['Aéroport Charles de Gaulle 2 TGV', 'Saint-Rémy-lès-Chevreuse'],
      ['Aéroport Charles de Gaulle 2 TGV', 'Massy - Palaiseau'],
      ['Mitry - Claye', 'Robinson'],
      ['Gare du Nord', 'Massy - Palaiseau'],
    ]);
    const direct = south[1];
    const omnibus = south[0];
    const directNames = names(network, direct?.stationIds ?? []);
    expect(directNames).toContain('Gare du Nord');
    expect(directNames).not.toContain('Le Bourget');
    expect(names(network, omnibus?.stationIds ?? [])).toContain('Le Bourget');
    expect(b?.patterns.filter((p) => p.directionId === 1)).toHaveLength(4);
  });
});
