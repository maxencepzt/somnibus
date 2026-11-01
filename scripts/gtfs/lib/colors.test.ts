import { DEFAULT_COLORS, lineColors, normalizeColor } from './colors';

describe('normalizeColor', () => {
  it.each([
    ['FFCD00', '#FFCD00'],
    ['5291ce', '#5291CE'],
    ['#00a88f', '#00A88F'],
  ])('normalizes %p', (input, expected) => {
    expect(normalizeColor(input)).toBe(expected);
  });

  it.each(['', 'FFF', 'red', undefined, 'GGGGGG'])('rejects %p', (input) => {
    expect(normalizeColor(input)).toBeNull();
  });
});

describe('lineColors', () => {
  it('keeps both colors when present', () => {
    expect(lineColors('FFCD00', '000000', 'metro')).toEqual({
      color: '#FFCD00',
      textColor: '#000000',
    });
  });

  it('derives a readable text color when only the line color is given', () => {
    expect(lineColors('FFCD00', '', 'metro').textColor).toBe('#000000');
    expect(lineColors('003CA6', undefined, 'metro').textColor).toBe('#FFFFFF');
  });

  it('falls back to the mode defaults when the line color is missing', () => {
    expect(lineColors('', '', 'train')).toEqual(DEFAULT_COLORS.train);
    expect(lineColors(undefined, 'FFFFFF', 'bus')).toEqual(DEFAULT_COLORS.bus);
  });
});
