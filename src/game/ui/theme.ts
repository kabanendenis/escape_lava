// Phaser theme constants — mirror of the design tokens in src/ui/tokens.css
// ("Obsidian & Embers", default obsidian theme). tokens.css is the single
// source of truth: when a token value changes there, update the hex here.
// The Phaser canvas cannot follow the CSS `data-theme` switch, so these
// consts always hold the obsidian values. Numeric consts are for Phaser
// graphics/text tint APIs; the matching *_CSS consts are '#rrggbb' strings
// for Phaser text styles and inline DOM CSS.

export const BG = 0x161210;
export const BG_CSS = '#161210';
export const SURFACE = 0x211b17;
export const SURFACE_CSS = '#211b17';
export const SURFACE_2 = 0x2c251f;
export const SURFACE_2_CSS = '#2c251f';
export const SURFACE_3 = 0x3a3129;
export const SURFACE_3_CSS = '#3a3129';
export const BORDER = 0x463b31;
export const BORDER_CSS = '#463b31';
export const BORDER_STRONG = 0x5f5041;
export const BORDER_STRONG_CSS = '#5f5041';
export const TEXT = 0xf4ede3;
export const TEXT_CSS = '#f4ede3';
export const TEXT_MUTED = 0xb8a894;
export const TEXT_MUTED_CSS = '#b8a894';
export const TEXT_FAINT = 0x9a8a74;
export const TEXT_FAINT_CSS = '#9a8a74';

export const ACCENT = 0xf96d1b;
export const ACCENT_CSS = '#f96d1b';
export const ACCENT_HOVER = 0xff8438;
export const ACCENT_HOVER_CSS = '#ff8438';
export const ACCENT_ACTIVE = 0xe05a0e;
export const ACCENT_ACTIVE_CSS = '#e05a0e';
export const ACCENT_TEXT = 0xff8f4d;
export const ACCENT_TEXT_CSS = '#ff8f4d';

export const INFO = 0x38b6d9;
export const INFO_CSS = '#38b6d9';
export const INFO_TEXT = 0x7dd7f2;
export const INFO_TEXT_CSS = '#7dd7f2';
export const INFO_INK = 0x06222b;
export const INFO_INK_CSS = '#06222b';

export const DANGER = 0xf0524a;
export const DANGER_CSS = '#f0524a';
export const DANGER_TEXT = 0xff7a70;
export const DANGER_TEXT_CSS = '#ff7a70';

export const SUCCESS = 0x53b981;
export const SUCCESS_CSS = '#53b981';
export const SUCCESS_TEXT = 0x74d69f;
export const SUCCESS_TEXT_CSS = '#74d69f';

export const FOCUS = 0x5fd4e6;
export const FOCUS_CSS = '#5fd4e6';
export const OVERLAY_CSS = 'rgb(10 7 5 / 68%)';

export const RADIUS_SM = 8;
export const RADIUS_MD = 12;
export const RADIUS_LG = 18;
export const RADIUS_FULL = 999;

export const FONT_DISPLAY = 'Barlow Condensed';
export const FONT_BODY = 'Inter';

export const THEME = {
  bg: BG,
  panel: SURFACE,
  surface: SURFACE,
  surface2: SURFACE_2,
  surface3: SURFACE_3,
  text: TEXT,
  muted: TEXT_MUTED,
  faint: TEXT_FAINT,
  accent: ACCENT,
  accentHover: ACCENT_HOVER,
  accentActive: ACCENT_ACTIVE,
  accentText: ACCENT_TEXT,
  info: INFO,
  infoText: INFO_TEXT,
  danger: DANGER,
  dangerText: DANGER_TEXT,
  success: SUCCESS,
  successText: SUCCESS_TEXT,
  focus: FOCUS,
  border: BORDER,
  borderStrong: BORDER_STRONG,
  radiusSm: RADIUS_SM,
  radiusMd: RADIUS_MD,
  radiusLg: RADIUS_LG,
  radiusFull: RADIUS_FULL,
  fontDisplay: FONT_DISPLAY,
  fontBody: FONT_BODY,
} as const;
