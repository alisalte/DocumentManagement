import { MD3DarkTheme, MD3LightTheme, configureFonts, type MD3Theme } from 'react-native-paper';
import type { Palette } from './palettes';

/** Paper components follow the active Fillo Pro palette. */
export function buildPaperTheme(colors: Palette, dark: boolean): MD3Theme {
  const base = dark ? MD3DarkTheme : MD3LightTheme;
  return {
    ...base,
    // Paper multiplies this by 4 for buttons and outlined inputs: 12px corners.
    roundness: 3,
    colors: {
      ...base.colors,
      primary: colors.accent,
      primaryContainer: colors.accentSoft,
      secondary: colors.text,
      error: colors.danger,
      background: colors.background,
      surface: colors.card,
      surfaceVariant: colors.background,
      onSurface: colors.ink,
      onSurfaceVariant: colors.muted,
      outline: colors.lineStrong,
      outlineVariant: colors.line,
    },
    fonts: configureFonts({ config: { fontFamily: 'Vazir' } }),
  };
}
