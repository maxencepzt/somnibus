import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ensureNetwork } from './ensure-network';

const demo = (version: string, extra = '') =>
  JSON.stringify({ source: { feedVersion: version }, extra });

describe('ensureNetwork', () => {
  let dir: string;
  let paths: { target: string; fixture: string };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'somnibus-ensure-'));
    paths = {
      target: join(dir, 'assets', 'data', 'network.json'),
      fixture: join(dir, 'fixture.json'),
    };
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('does nothing without a fixture', () => {
    expect(ensureNetwork(paths)).toBe('no-fixture');
  });

  it('copies the demo when no network exists', async () => {
    await writeFile(paths.fixture, demo('demo-fixture-1'));
    expect(ensureNetwork(paths)).toBe('copied');
    expect(await readFile(paths.target, 'utf8')).toBe(demo('demo-fixture-1'));
  });

  it.each(['demo-fixture-1', 'fixture-1'])('replaces an outdated demo copy (%s)', async (old) => {
    await writeFile(paths.fixture, demo('demo-fixture-2'));
    ensureNetwork(paths);
    await writeFile(paths.target, demo(old));
    expect(ensureNetwork(paths)).toBe('updated');
    expect(await readFile(paths.target, 'utf8')).toBe(demo('demo-fixture-2'));
  });

  it('leaves an up-to-date demo copy alone', async () => {
    await writeFile(paths.fixture, demo('demo-fixture-1'));
    ensureNetwork(paths);
    expect(ensureNetwork(paths)).toBe('unchanged');
  });

  it.each([
    ['a generated network', demo('20261101')],
    ['a network without feedVersion', JSON.stringify({ source: {} })],
    ['an unreadable file', '{ not json'],
  ])('never touches %s', async (_label, content) => {
    await writeFile(paths.fixture, demo('demo-fixture-2'));
    ensureNetwork(paths);
    await writeFile(paths.target, content);
    expect(ensureNetwork(paths)).toBe('kept');
    expect(await readFile(paths.target, 'utf8')).toBe(content);
  });
});
