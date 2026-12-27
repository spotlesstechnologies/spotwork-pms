'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Theme = 'system' | 'light' | 'dark';

interface Preferences {
  theme: Theme;
  sidebarCollapsed: boolean;
  /** Single letters that do something, for those who want them. */
  shortcuts: boolean;
  /** Limits lists to one organisation; empty means all the person can see. */
  organisationId: string;
  /** Whose work Home shows. Null until the person chooses. */
  homeMine: boolean | null;
  setHomeMine: (mine: boolean) => void;
  setTheme: (theme: Theme) => void;
  toggleSidebar: () => void;
  setShortcuts: (on: boolean) => void;
  setOrganisation: (id: string) => void;
}

export const PREFERENCES_KEY = 'spotwork.preferences';

export const usePreferences = create<Preferences>()(
  persist(
    (set) => ({
      theme: 'system',
      sidebarCollapsed: false,
      shortcuts: true,
      organisationId: '',
      homeMine: null,
      setHomeMine: (homeMine) => set({ homeMine }),
      setTheme: (theme) => {
        set({ theme });
        applyTheme(theme);
      },
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setShortcuts: (shortcuts) => set({ shortcuts }),
      setOrganisation: (organisationId) => set({ organisationId }),
    }),
    // Read after mounting, so the first client render matches the server's.
    { name: PREFERENCES_KEY, skipHydration: true },
  ),
);

export function applyTheme(theme: Theme) {
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

/** Runs before first paint, so a dark-mode user never sees a light flash. */
export const THEME_SCRIPT = `try{var t=JSON.parse(localStorage.getItem('${PREFERENCES_KEY}')||'{}').state?.theme;document.documentElement.dataset.theme=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light'}catch{}`;
