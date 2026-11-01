import { lineMatchRank, normalizeSearch, stationMatches } from './lineSearch';

describe('normalizeSearch', () => {
  it('drops case, accents, spaces and dashes', () => {
    expect(normalizeSearch(' RER A ')).toBe('rera');
    expect(normalizeSearch('Reuilly–Diderot')).toBe('reuillydiderot');
    expect(normalizeSearch('Métro 13')).toBe('metro13');
  });
});

describe('lineMatchRank', () => {
  const m13 = { shortName: '13', mode: 'metro' } as const;
  const m1 = { shortName: '1', mode: 'metro' } as const;
  const rerA = { shortName: 'A', mode: 'rer' } as const;

  it('matches the number alone, exactly or as a prefix', () => {
    expect(lineMatchRank(m13, '13')).toBe(0);
    expect(lineMatchRank(m13, '1')).toBe(1);
    expect(lineMatchRank(m1, '1')).toBe(0);
    expect(lineMatchRank(m1, '13')).toBeNull();
  });

  it('matches the mode and the letter', () => {
    expect(lineMatchRank(rerA, 'RER A')).toBe(0);
    expect(lineMatchRank(rerA, 'rer')).toBe(1);
    expect(lineMatchRank(m13, 'métro 13')).toBe(0);
    expect(lineMatchRank(rerA, 'metro')).toBeNull();
  });

  it('matches everything on an empty query', () => {
    expect(lineMatchRank(rerA, '  ')).toBe(0);
  });
});

describe('stationMatches', () => {
  it('finds stations without accents or dashes', () => {
    expect(stationMatches('Château de Vincennes', 'chateau')).toBe(true);
    expect(stationMatches('Reuilly–Diderot', 'reuilly diderot')).toBe(true);
    expect(stationMatches('Nation', 'bastille')).toBe(false);
  });
});
