import { create } from 'zustand';

export type ThemeMode = 'light' | 'dark';

const THEME_STORAGE_KEY = 'taskflow-theme';

export function resolveThemeClass(theme: ThemeMode): boolean {
  return theme === 'dark';
}

export function applyThemeToDocument(theme: ThemeMode) {
  if (typeof document === 'undefined') return;
  const isDark = resolveThemeClass(theme);
  document.documentElement.classList.toggle('dark', isDark);
}

interface ThemeStoreState {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  initTheme: () => void;
}

export const useThemeStore = create<ThemeStoreState>((set) => ({
  theme: 'light',
  setTheme: (theme) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    }
    applyThemeToDocument(theme);
    set({ theme });
  },
  initTheme: () => {
    if (typeof window === 'undefined') return;
    const saved = localStorage.getItem(THEME_STORAGE_KEY) as ThemeMode | null;
    const validTheme: ThemeMode =
      saved === 'light' || saved === 'dark' ? saved : 'light';
    applyThemeToDocument(validTheme);
    set({ theme: validTheme });
  },
}));
