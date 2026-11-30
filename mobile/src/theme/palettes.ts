/** Fillo Pro palettes — same teal/navy identity as the web app, in three modes. */
export type ThemeMode = 'light' | 'paper' | 'dark';

export interface Palette {
  background: string;
  card: string;
  /** Headings and primary text. */
  ink: string;
  /** Body text. */
  text: string;
  muted: string;
  subtle: string;
  line: string;
  lineStrong: string;
  accent: string;
  accentPressed: string;
  accentSoft: string;
  accentLine: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
}

const status = {
  danger: '#e11d48',
  dangerSoft: '#fff1f2',
  success: '#059669',
  successSoft: '#ecfdf5',
  warning: '#d97706',
  warningSoft: '#fffbeb',
} as const;

/** Light: the Limitless-style admin look — blue-gray content, white cards, teal brand. */
const light: Palette = {
  background: '#f2f5f9',
  card: '#ffffff',
  ink: '#1a2332',
  text: '#3a4a5e',
  muted: '#5a6a7f',
  subtle: '#8b98ab',
  line: '#e5eaf1',
  lineStrong: '#d6dde8',
  accent: '#237373',
  accentPressed: '#1e5d5d',
  accentSoft: '#e3f1f1',
  accentLine: '#b6e3e3',
  ...status,
};

/** Paper (کاغذی): warm cream surfaces like a printed archive page. */
const paper: Palette = {
  background: '#f7f5ee',
  card: '#fdfcf6',
  ink: '#2b3038',
  text: '#43423c',
  muted: '#6f6a57',
  subtle: '#a9a28c',
  line: '#ece8da',
  lineStrong: '#dcd6c3',
  accent: '#237373',
  accentPressed: '#1e5d5d',
  accentSoft: '#e8f0ea',
  accentLine: '#c9dcd2',
  ...status,
};

/** Dark: deep ocean navy with softened brand accents (mirrors the web dark remap). */
const dark: Palette = {
  background: '#1a2332',
  card: '#232f3f',
  ink: '#f1faee',
  text: '#c5cdd8',
  muted: '#a4b0be',
  subtle: '#7c8b9b',
  line: '#33404f',
  lineStrong: '#465363',
  accent: '#2d8b8b',
  accentPressed: '#63b9b9',
  accentSoft: '#2a3f42',
  accentLine: '#3d6563',
  danger: '#f87171',
  dangerSoft: '#40262b',
  success: '#34d399',
  successSoft: '#1f3a33',
  warning: '#fbbf24',
  warningSoft: '#3d3325',
};

export const palettes: Record<ThemeMode, Palette> = { light, paper, dark };
