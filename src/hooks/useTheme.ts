import { useEffect, useState } from 'react';
import type { ThemeMode } from '../types/tempad';

const THEME_STORAGE_KEY = 'tempad_theme_mode';

export function getInitialLocalTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light' || saved === 'system') {
      return saved;
    }
  } catch {
    // ignore storage access issues
  }
  return 'dark';
}

export function useThemeEffect(themeMode: ThemeMode) {
  const [resolvedTheme, setResolvedTheme] = useState<'dark' | 'light'>('dark');

  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themeMode);
    } catch {
      // ignore
    }

    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const target: 'dark' | 'light' =
        themeMode === 'system' ? (media.matches ? 'dark' : 'light') : themeMode;

      const root = document.documentElement;
      if (target === 'dark') {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }

      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.setAttribute('content', target === 'dark' ? '#080B09' : '#F1F5F2');
      }
      setResolvedTheme(target);
    };

    applyTheme();
    media.addEventListener?.('change', applyTheme);
    return () => media.removeEventListener?.('change', applyTheme);
  }, [themeMode]);

  return resolvedTheme;
}
