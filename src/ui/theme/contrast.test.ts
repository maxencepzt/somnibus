import { BLACK, contrastRatio, readableTextOn, relativeLuminance, WHITE } from './contrast';

describe('contrastRatio', () => {
  it('gives 21:1 for black on white, in any order', () => {
    expect(contrastRatio(BLACK, WHITE)).toBeCloseTo(21, 5);
    expect(contrastRatio(WHITE, BLACK)).toBeCloseTo(21, 5);
  });

  it('gives 1:1 for identical colors', () => {
    expect(contrastRatio('#5291CE', '#5291ce')).toBeCloseTo(1, 5);
  });

  it('matches a known WCAG reference value', () => {
    // #767676 sur blanc : 4,54:1, la valeur de référence pour le gris AA.
    expect(contrastRatio('#767676', WHITE)).toBeCloseTo(4.54, 2);
  });

  it('accepts short hex and rejects invalid colors', () => {
    expect(relativeLuminance('#fff')).toBeCloseTo(1, 5);
    expect(() => relativeLuminance('red')).toThrow(/Couleur invalide/);
  });
});

describe('readableTextOn', () => {
  it('picks black on light line colors', () => {
    expect(readableTextOn('#FFCD00')).toBe(BLACK); // métro 1
    expect(readableTextOn('#5291CE')).toBe(BLACK); // RER B : le blanc n'atteint pas 4,5:1
  });

  it('picks white on dark line colors', () => {
    expect(readableTextOn('#003CA6')).toBe(WHITE); // métro 2
    expect(readableTextOn('#62259D')).toBe(WHITE); // métro 14
  });

  it('keeps the preferred color when it is readable enough', () => {
    expect(readableTextOn('#003CA6', '#FFFFFF')).toBe('#FFFFFF');
    expect(readableTextOn('#FFCD00', '#1F1F1F')).toBe('#1F1F1F');
  });

  it('overrides the preferred color when it is not readable', () => {
    expect(readableTextOn('#5291CE', '#FFFFFF')).toBe(BLACK);
    expect(readableTextOn('#5291CE', 'oops')).toBe(BLACK);
  });
});
