import { Easing, TextStyle } from 'react-native';

import type { RepQuality } from '../core';

const palette = {
  bg: '#000000',
  surface: '#111113',
  elevated: '#1C1C1E',
  graphite: '#2C2C2E',
  separator: 'rgba(255,255,255,0.10)',
  label: '#FFFFFF',
  secondary: 'rgba(235,235,245,0.60)',
  tertiary: 'rgba(235,235,245,0.30)',
  signal: '#30D158',
  destructive: '#FF453A',
  /** iOS dark systemOrange. */
  amber: '#FF9F0A',
} as const;

export const color = {
  ...palette,
  quality: {
    full: palette.signal,
    good: palette.label,
    shallow: palette.graphite,
  } satisfies Record<RepQuality, string>,
  fill: {
    tinted: 'rgba(255,255,255,0.10)',
    pill: 'rgba(255,255,255,0.08)',
    ringTrack: 'rgba(255,255,255,0.12)',
    signalSoft: 'rgba(48,209,88,0.14)',
    segmentTrack: 'rgba(118,118,128,0.24)',
    segmentOn: '#5A5A5E',
    switchOff: 'rgba(120,120,128,0.32)',
    grabber: 'rgba(255,255,255,0.25)',
    pressed: 'rgba(255,255,255,0.06)',
    scrim: 'rgba(0,0,0,0.55)',
    chartLabel: 'rgba(235,235,245,0.4)',
    signalLine: 'rgba(48,209,88,0.45)',
    signalBand: 'rgba(48,209,88,0.10)',
    brandStroke: 'rgba(255,255,255,0.18)',
    destructiveSoft: 'rgba(255, 69, 58, 0.28)',
    destructiveSoftBorder: 'rgba(255, 69, 58, 0.40)',
    /** color.amber at 16% opacity: a faint tint, no border. */
    amberSoft: 'rgba(255, 159, 10, 0.16)',
  },
  /** Slightly lifted camera backdrop (FaceCentering), not plain bg. */
  faceBg: '#0A0A0C',
} as const;

/** System font (SF Pro; iOS switches to SF Pro Display at 20 pt and up). */
export const type = {
  largeTitle: { fontSize: 34, lineHeight: 41, fontWeight: '700' },
  title1: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  title2: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 22, fontWeight: '400' },
  subhead: { fontSize: 15, lineHeight: 20, fontWeight: '400' },
  footnote: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '400' },
  /** Leaderboard / challenge scores (existing screens). */
  score: { fontSize: 18, lineHeight: 22, fontWeight: '600' },
  /** Welcome lead copy (existing screens). */
  lead: { fontSize: 19, lineHeight: 27, fontWeight: '400' },
  /** Body at 17/23, used by onboarding leads. */
  bodyLoose: { fontSize: 17, lineHeight: 23, fontWeight: '400' },
  /** Body at 17/24, used by session / empty-state subcopy. */
  bodyTall: { fontSize: 17, lineHeight: 24, fontWeight: '400' },
  micro: { fontSize: 11, lineHeight: 13, fontWeight: '600' },
  callout: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
  calloutList: { fontSize: 16, lineHeight: 21, fontWeight: '400' },
  welcomeMark: { fontSize: 40, lineHeight: 48, fontWeight: '700', letterSpacing: -1.6 },
  monogram: { fontSize: 36, fontWeight: '800', letterSpacing: -1.5 },
  chartTick: { fontSize: 10, fontWeight: '400' },
  hero: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  /** The in-set rep counter: regular SF Pro Display Bold, no condensed face, no font files. */
  counter: { fontSize: 180, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -4 },
} as const satisfies Record<string, TextStyle>;

export type TypeVariant = keyof typeof type;

export const HERO_MIN = 28;
export const HERO_MAX = 150;

/** App-wide cap: type never grows past Large (the designed size). Smaller sizes still shrink. */
export const MAX_FONT_SIZE_MULTIPLIER = 1;

/** Big numbers sit on a tight line box (0.92 of the size), as in the mockup frames. */
export const HERO_LINE = 0.92;
/** SF Pro's natural line height (ascender + descender) as a share of the font size. */
export const SF_LINE = 1.19;

/**
 * How much to pull a big number in at the top and at the bottom so its box is HERO_LINE × size
 * without clipping. A lineHeight below the font's own line height cuts off the top of the
 * glyphs on iOS, so big numbers use the full line height and use negative margins instead
 * (the same box and glyph position as CSS line-height 0.92 in the mockups).
 */
export function heroTrim(fontSize: number): number {
  return Math.round((fontSize * (SF_LINE - HERO_LINE)) / 2);
}

export function heroLineHeight(fontSize: number): number {
  return Math.round(fontSize * SF_LINE);
}

export function hero(size: number): TextStyle {
  const fontSize = Math.max(HERO_MIN, Math.min(HERO_MAX, size));
  return { ...type.hero, fontSize, lineHeight: heroLineHeight(fontSize) };
}

/** Official scale is xxs–xxl (4/8/12/16/20/24/32). Extra names keep existing layouts from snapping. */
export const space = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  hair: 2,
  tight: 6,
  compact: 10,
  inset: 14,
  loose: 18,
  cozy: 22,
  mid: 26,
  section: 28,
  sheet: 34,
  display: 40,
  block: 48,
  1: 1,
  3: 3,
  5: 5,
  17: 17,
  30: 30,
  33: 33,
  46: 46,
  80: 80,
  90: 90,
  120: 120,
  150: 150,
} as const;

export const radius = { tile: 8, segmented: 9, list: 14, card: 16, sheet: 34, capsule: 999, grabber: 3, hair: 2, chip: 4, tight: 10, control: 12, pill: 15, bubble: 18, track: 20, avatar: 28, badge: 36, well: 38 } as const;

export const hit = 44;

export const gutter = space.lg;

export const motion = {
  press: 120,
  standard: 250,
  standardMin: 200,
  standardMax: 300,
  ring: 600,
  roll: 180,
  lock: 250,
  sweep: 1000,
  fade: 250,
  /** Reduce Motion: every move becomes a plain crossfade this long. */
  crossfade: 200,
  easing: Easing.out(Easing.cubic),
  pressScale: 0.98,
  /** Pressed opacity when Reduce Motion is on (replaces the scale). */
  pressDim: 0.7,
} as const;

// ---- Contrast helpers (WCAG 2.x), used by the token tests. -------------------------------

type RGBA = { r: number; g: number; b: number; a: number };

export function parseColor(value: string): RGBA {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
  }
  const rgba = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(value);
  if (rgba) {
    return { r: +rgba[1], g: +rgba[2], b: +rgba[3], a: rgba[4] == null ? 1 : +rgba[4] };
  }
  throw new Error(`Unsupported color: ${value}`);
}

/** Composite a (possibly translucent) foreground over an opaque background. */
export function composite(fg: string, bg: string): RGBA {
  const f = parseColor(fg);
  const b = parseColor(bg);
  const mix = (x: number, y: number) => x * f.a + y * (1 - f.a);
  return { r: mix(f.r, b.r), g: mix(f.g, b.g), b: mix(f.b, b.b), a: 1 };
}

function luminance({ r, g, b }: RGBA): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG contrast ratio of `fg` drawn on the opaque `bg`. */
export function contrast(fg: string, bg: string): number {
  const l1 = luminance(composite(fg, bg));
  const l2 = luminance(parseColor(bg));
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}
