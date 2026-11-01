import { at, T0 } from '../testing/builders';
import {
  createFavorite,
  favoriteToTripRequest,
  findDuplicate,
  markFavoriteUsed,
  moveFavorite,
  reorderFavorites,
  sortFavorites,
} from './favorites';
import type { Favorite } from './types';

const favorite = (overrides: Partial<Favorite> & Pick<Favorite, 'id'>): Favorite => ({
  lineId: 'M',
  originId: 'm0',
  destinationId: 'm5',
  wakeStopsBefore: 1,
  createdAt: T0,
  lastUsedAt: null,
  order: 0,
  ...overrides,
});

const input = {
  id: 'fav-new',
  lineId: 'M',
  originId: null,
  destinationId: 'm5',
  wakeStopsBefore: 2 as const,
};

describe('createFavorite', () => {
  it('creates a favorite with the id given by the caller, at the end of the list', () => {
    const existing = [
      favorite({ id: 'a', order: 0, destinationId: 'm3' }),
      favorite({ id: 'b', order: 4, destinationId: 'm4' }),
    ];
    expect(createFavorite(input, existing, T0 + 1)).toEqual({
      ok: true,
      value: { ...input, createdAt: T0 + 1, lastUsedAt: null, order: 5 },
    });
  });

  it('starts at order 0 in an empty list', () => {
    const result = createFavorite(input, [], T0);
    expect(result.ok && result.value.order).toBe(0);
  });

  it('refuses a duplicate of an existing favorite', () => {
    const existing = [favorite({ id: 'home', originId: null })];
    expect(createFavorite({ ...input, wakeStopsBefore: 1 }, existing, T0)).toEqual({
      ok: false,
      error: { code: 'DUPLICATE', existingId: 'home' },
    });
  });

  it('refuses identical origin and destination', () => {
    expect(createFavorite({ ...input, originId: 'm5' }, [], T0)).toEqual({
      ok: false,
      error: { code: 'SAME_STATION' },
    });
  });
});

describe('findDuplicate', () => {
  const list = [favorite({ id: 'a' }), favorite({ id: 'b', originId: null })];

  it('matches the same line, origin and destination whatever the wake setting', () => {
    expect(findDuplicate(list, { lineId: 'M', originId: 'm0', destinationId: 'm5' })?.id).toBe('a');
    expect(findDuplicate(list, { lineId: 'M', originId: null, destinationId: 'm5' })?.id).toBe('b');
  });

  it('does not match another trip', () => {
    expect(
      findDuplicate(list, { lineId: 'M', originId: 'm1', destinationId: 'm5' }),
    ).toBeUndefined();
    expect(
      findDuplicate(list, { lineId: 'R', originId: 'm0', destinationId: 'm5' }),
    ).toBeUndefined();
  });

  it('can ignore the favorite being edited', () => {
    expect(
      findDuplicate(list, { lineId: 'M', originId: 'm0', destinationId: 'm5' }, 'a'),
    ).toBeUndefined();
  });
});

describe('favoriteToTripRequest', () => {
  it('starts from the saved station', () => {
    expect(favoriteToTripRequest(favorite({ id: 'a', wakeStopsBefore: 3 }), null)).toEqual({
      ok: true,
      value: {
        lineId: 'M',
        destinationId: 'm5',
        origin: { kind: 'station', stationId: 'm0' },
        wakeStopsBefore: 3,
      },
    });
  });

  it('starts from the current position when the favorite has no origin', () => {
    const position = at(100, 100);
    expect(favoriteToTripRequest(favorite({ id: 'a', originId: null }), position)).toEqual({
      ok: true,
      value: {
        lineId: 'M',
        destinationId: 'm5',
        origin: { kind: 'position', position },
        wakeStopsBefore: 1,
      },
    });
  });

  it('needs a position when the favorite has no origin', () => {
    expect(favoriteToTripRequest(favorite({ id: 'a', originId: null }), null)).toEqual({
      ok: false,
      error: { code: 'POSITION_REQUIRED' },
    });
  });
});

describe('sortFavorites', () => {
  it('sorts by order, then most recently used, then never used, then oldest created', () => {
    const list = [
      favorite({ id: 'later', order: 2 }),
      favorite({ id: 'never-old', order: 1, createdAt: T0 }),
      favorite({ id: 'used-old', order: 1, lastUsedAt: T0 + 10 }),
      favorite({ id: 'never-new', order: 1, createdAt: T0 + 5 }),
      favorite({ id: 'used-new', order: 1, lastUsedAt: T0 + 20 }),
      favorite({ id: 'first', order: 0 }),
    ];
    expect(sortFavorites(list).map((f) => f.id)).toEqual([
      'first',
      'used-new',
      'used-old',
      'never-old',
      'never-new',
      'later',
    ]);
  });

  it('does not mutate its input', () => {
    const list = [favorite({ id: 'b', order: 1 }), favorite({ id: 'a', order: 0 })];
    sortFavorites(list);
    expect(list.map((f) => f.id)).toEqual(['b', 'a']);
  });
});

describe('markFavoriteUsed', () => {
  it('records when the favorite was last used', () => {
    const f = favorite({ id: 'a' });
    expect(markFavoriteUsed(f, T0 + 99)).toEqual({ ...f, lastUsedAt: T0 + 99 });
  });
});

describe('reorderFavorites', () => {
  const list = [
    favorite({ id: 'a', order: 0 }),
    favorite({ id: 'b', order: 1 }),
    favorite({ id: 'c', order: 2 }),
  ];

  it('renumbers favorites following the given ids', () => {
    expect(reorderFavorites(list, ['c', 'a', 'b']).map((f) => [f.id, f.order])).toEqual([
      ['c', 0],
      ['a', 1],
      ['b', 2],
    ]);
  });

  it('counts a repeated id only once, at its first place', () => {
    expect(reorderFavorites(list, ['b', 'a', 'b', 'c']).map((f) => [f.id, f.order])).toEqual([
      ['b', 0],
      ['a', 1],
      ['c', 2],
    ]);
  });

  it('keeps unlisted favorites after the listed ones and ignores unknown ids', () => {
    expect(reorderFavorites(list, ['zzz', 'b']).map((f) => [f.id, f.order])).toEqual([
      ['b', 0],
      ['a', 1],
      ['c', 2],
    ]);
  });
});

describe('moveFavorite', () => {
  const list = [
    favorite({ id: 'a', order: 0 }),
    favorite({ id: 'b', order: 1 }),
    favorite({ id: 'c', order: 2 }),
  ];

  it('moves a favorite to a new position', () => {
    expect(moveFavorite(list, 'c', 0).map((f) => f.id)).toEqual(['c', 'a', 'b']);
    expect(moveFavorite(list, 'a', 1).map((f) => f.id)).toEqual(['b', 'a', 'c']);
  });

  it('clamps the target position', () => {
    expect(moveFavorite(list, 'a', 99).map((f) => f.id)).toEqual(['b', 'c', 'a']);
    expect(moveFavorite(list, 'c', -4).map((f) => f.id)).toEqual(['c', 'a', 'b']);
  });

  it('leaves the list untouched for an unknown id', () => {
    expect(moveFavorite(list, 'nope', 0).map((f) => [f.id, f.order])).toEqual([
      ['a', 0],
      ['b', 1],
      ['c', 2],
    ]);
  });
});
