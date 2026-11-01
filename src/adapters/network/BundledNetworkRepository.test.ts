import fixture from '../../../fixtures/network.fixture.json';

import { BundledNetworkRepository, InvalidNetworkError } from './BundledNetworkRepository';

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

  it('reads the real bundled file by default', async () => {
    await expect(new BundledNetworkRepository().load()).resolves.toMatchObject({
      schemaVersion: 1,
    });
  });
});
