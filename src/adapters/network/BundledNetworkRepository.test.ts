import fixture from '../../../fixtures/network.fixture.json';

import { BundledNetworkRepository, InvalidNetworkError } from './BundledNetworkRepository';

// assets/data/network.json est produit par postinstall ou par `npm run gtfs` et n'est pas versionné :
// le test ne doit pas en dépendre. On sert la fixture à sa place (module virtuel s'il est absent).
jest.mock(
  '../../../assets/data/network.json',
  () => jest.requireActual('../../../fixtures/network.fixture.json'),
  { virtual: true },
);

describe('BundledNetworkRepository', () => {
  it('loads and validates the bundled network once', async () => {
    const loadRaw = jest.fn(() => fixture as unknown);
    const repo = new BundledNetworkRepository(loadRaw);
    const network = await repo.load();
    await repo.load();
    expect(network.lines.map((l) => l.shortName)).toEqual(expect.arrayContaining(['1', 'B']));
    expect(loadRaw).toHaveBeenCalledTimes(1);
  });

  it('rejects an invalid network with readable problems', async () => {
    const repo = new BundledNetworkRepository(() => ({ schemaVersion: 2 }));
    await expect(repo.load()).rejects.toBeInstanceOf(InvalidNetworkError);
  });

  it('requires assets/data/network.json by default', async () => {
    await expect(new BundledNetworkRepository().load()).resolves.toEqual(fixture);
  });
});
