import { ExpoCurrentPositionProvider } from './ExpoCurrentPositionProvider';

const location = (lat: number) => ({
  coords: {
    latitude: lat,
    longitude: 2,
    accuracy: 40,
    altitude: null,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
  },
  timestamp: 5,
});

function api(overrides: Record<string, jest.Mock> = {}) {
  return {
    getForegroundPermissionsAsync: jest.fn(async () => ({ granted: true })),
    getLastKnownPositionAsync: jest.fn(async () => null),
    getCurrentPositionAsync: jest.fn(async () => location(48.9)),
    ...overrides,
  } as unknown as ConstructorParameters<typeof ExpoCurrentPositionProvider>[0];
}

describe('ExpoCurrentPositionProvider', () => {
  it('returns null without permission and never asks for it', async () => {
    const provider = new ExpoCurrentPositionProvider(
      api({ getForegroundPermissionsAsync: jest.fn(async () => ({ granted: false })) }),
    );
    await expect(provider.current()).resolves.toBeNull();
  });

  it('prefers a recent cached position', async () => {
    const provider = new ExpoCurrentPositionProvider(
      api({ getLastKnownPositionAsync: jest.fn(async () => location(48.8)) }),
    );
    await expect(provider.current()).resolves.toEqual({
      position: { lat: 48.8, lon: 2 },
      accuracyMeters: 40,
      timestamp: 5,
    });
  });

  it('falls back to a fresh position, or null on timeout or error', async () => {
    await expect(new ExpoCurrentPositionProvider(api()).current()).resolves.toMatchObject({
      position: { lat: 48.9 },
    });

    const never = api({ getCurrentPositionAsync: jest.fn(() => new Promise(() => {})) });
    await expect(
      new ExpoCurrentPositionProvider(never, { maxAgeMs: 1, timeoutMs: 10 }).current(),
    ).resolves.toBeNull();

    const failing = api({
      getForegroundPermissionsAsync: jest.fn(async () => Promise.reject(new Error('x'))),
    });
    await expect(new ExpoCurrentPositionProvider(failing).current()).resolves.toBeNull();
  });
});
