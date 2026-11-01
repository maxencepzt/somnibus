import fixture from '../../../fixtures/network.fixture.json';
import { DEMO_FEED_VERSION_PREFIX, isDemoNetwork } from './demo';
import type { NetworkSource } from './types';

const source = (feedVersion?: string): { source: NetworkSource } => ({
  source: {
    name: 'n',
    license: 'l',
    licenseUrl: 'u',
    url: 'u',
    attribution: 'a',
    ...(feedVersion === undefined ? {} : { feedVersion }),
  },
});

describe('isDemoNetwork', () => {
  it('recognizes the demo prefix', () => {
    expect(DEMO_FEED_VERSION_PREFIX).toBe('demo-');
    expect(isDemoNetwork(source('demo-fixture-1'))).toBe(true);
  });

  it.each([undefined, '', '20261101', 'mini-1', 'xdemo-1'])(
    'treats feedVersion %p as a real network',
    (feedVersion) => {
      expect(isDemoNetwork(source(feedVersion))).toBe(false);
    },
  );

  it('flags the bundled fixture as a demo', () => {
    expect(isDemoNetwork(fixture)).toBe(true);
  });
});
