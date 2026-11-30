import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { palettes, type Palette, type ThemeMode } from './palettes';

const storageKey = 'dms.themeMode';

let mode: ThemeMode = 'light';
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

async function persist(next: ThemeMode) {
  try {
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') localStorage.setItem(storageKey, next);
      return;
    }
    await SecureStore.setItemAsync(storageKey, next);
  } catch {
    // The choice still applies for this run.
  }
}

/** Reads the saved mode once at startup (the root layout gates render on it). */
export async function initTheme(): Promise<void> {
  try {
    const saved =
      Platform.OS === 'web'
        ? typeof localStorage !== 'undefined'
          ? localStorage.getItem(storageKey)
          : null
        : await SecureStore.getItemAsync(storageKey);
    if (saved === 'light' || saved === 'paper' || saved === 'dark') {
      if (saved !== mode) {
        mode = saved;
        notify();
      }
    }
  } catch {
    // Keep the default light mode.
  }
}

export function setThemeMode(next: ThemeMode) {
  if (next === mode) return;
  mode = next;
  notify();
  void persist(next);
}

export function getThemeMode(): ThemeMode {
  return mode;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Current mode; re-renders the subscriber on every change. */
export function useThemeMode(): ThemeMode {
  return useSyncExternalStore(subscribe, getThemeMode);
}

/** Active palette; re-renders the subscriber on every mode change. */
export function useColors(): Palette {
  return palettes[useThemeMode()];
}
