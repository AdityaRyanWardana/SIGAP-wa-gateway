import { browser } from '$app/environment';
import type { ColorMode, ThemePreset } from '@wa-gateway/shared';

const THEME_KEY = 'sigap_theme_preset';
const MODE_KEY = 'sigap_color_mode';

export function getSavedTheme(): ThemePreset {
  if (!browser) return 'serindit-gold';
  const saved = localStorage.getItem(THEME_KEY) as ThemePreset | null;
  if (saved === 'serindit-gold' || saved === 'serindit-glass' || saved === 'safir') {
    return saved;
  }
  return 'serindit-gold';
}

export function getSavedColorMode(): ColorMode {
  if (!browser) return 'light';
  return localStorage.getItem(MODE_KEY) === 'dark' ? 'dark' : 'light';
}

export function applyTheme(preset: ThemePreset, mode: ColorMode) {
  if (!browser) return;
  localStorage.setItem(THEME_KEY, preset);
  localStorage.setItem(MODE_KEY, mode);
  document.documentElement.setAttribute('data-theme', preset);
  if (mode === 'dark') {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
}

