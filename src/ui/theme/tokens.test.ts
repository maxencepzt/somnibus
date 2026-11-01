import { contrastRatio, WCAG_AA_LARGE, WCAG_AA_NORMAL, WCAG_AA_UI } from './contrast';
import { colors, typography, type ColorTokens } from './tokens';

type PairKind = 'normal' | 'large' | 'ui';

/** Chaque couple premier plan / fond réellement employé par les composants. */
const PAIRS: readonly (readonly [keyof ColorTokens, keyof ColorTokens, PairKind])[] = [
  ['text', 'bg', 'normal'],
  ['text', 'surface', 'normal'],
  ['text', 'surfaceRaised', 'normal'],
  ['textMuted', 'bg', 'normal'],
  ['textMuted', 'surface', 'normal'],
  ['textMuted', 'surfaceRaised', 'normal'],
  ['accentText', 'bg', 'normal'],
  ['accentText', 'surface', 'normal'],
  ['onAccent', 'accent', 'normal'],
  ['danger', 'bg', 'normal'],
  ['danger', 'surface', 'normal'],
  ['onWarningSurface', 'warningSurface', 'normal'],
  ['onHold', 'holdTrack', 'normal'],
  ['onHold', 'holdFill', 'normal'],
  ['onAlarm', 'alarmBg', 'normal'],
  ['onAlarmButton', 'alarmButton', 'normal'],
  ['border', 'bg', 'ui'],
  ['border', 'surface', 'ui'],
  ['accent', 'bg', 'ui'],
  ['accent', 'surface', 'ui'],
];

const threshold: Record<PairKind, number> = {
  normal: WCAG_AA_NORMAL,
  large: WCAG_AA_LARGE,
  ui: WCAG_AA_UI,
};

describe.each(['dark', 'light'] as const)('%s theme', (scheme) => {
  const palette = colors[scheme];

  it.each(PAIRS)('%s on %s reaches AA (%s)', (fg, bg, kind) => {
    expect(contrastRatio(palette[fg], palette[bg])).toBeGreaterThanOrEqual(threshold[kind]);
  });

  it('is not pure black or pure white in the background', () => {
    expect(palette.bg.toUpperCase()).not.toBe('#000000');
    expect(palette.bg.toUpperCase()).not.toBe('#FFFFFF');
  });
});

describe('alarm screen', () => {
  it('has very high contrast (≥ 12:1) in both themes', () => {
    for (const scheme of ['dark', 'light'] as const) {
      const p = colors[scheme];
      expect(contrastRatio(p.onAlarm, p.alarmBg)).toBeGreaterThanOrEqual(12);
      expect(contrastRatio(p.onAlarmButton, p.alarmButton)).toBeGreaterThanOrEqual(12);
    }
  });
});

describe('typography', () => {
  it('flags large text consistently with WCAG (≥ 18 pt, or ≥ 14 pt bold)', () => {
    for (const style of Object.values(typography)) {
      const bold = Number(style.fontWeight) >= 700;
      const isLarge = style.fontSize >= 18 || (bold && style.fontSize >= 14);
      expect(style.large).toBe(isLarge);
    }
  });

  it('keeps the validated base sizes', () => {
    expect(typography.display.fontSize).toBe(96);
    expect(typography.title.fontSize).toBe(28);
    expect(typography.body.fontSize).toBe(17);
    expect(typography.caption.fontSize).toBe(13);
  });
});
