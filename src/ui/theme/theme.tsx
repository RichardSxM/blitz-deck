/**
 * The swappable theme seam (spec 0003 AC-12). Table background, grid, vignette and card back
 * read only from the active theme. Spec 0015: the provider takes a composed `Theme` value, one
 * card back plus one table, so the equipped back and table can come from different places (the
 * back at the root, the table on the match and tutorial screens).
 */
import { createContext, useContext, type ReactNode } from 'react';

import { looks, type CardBackLookId, type TableLookId, type Theme } from './tokens';

const cache = new Map<string, Theme>();

/** One back plus one table. The same pair always returns the same object (stable context). */
export function composeTheme(back: CardBackLookId, table: TableLookId): Theme {
  const key = `${back}|${table}`;
  let theme = cache.get(key);
  if (!theme) {
    theme = { cardBack: looks.cardBack[back], table: looks.table[table] };
    cache.set(key, theme);
  }
  return theme;
}

/** The default look: the BLITZ! back on Neon Grid. */
export const defaultTheme: Theme = composeTheme('blitz', 'neonGrid');

const ThemeContext = createContext<Theme>(defaultTheme);

export function ThemeProvider({
  theme = defaultTheme,
  children,
}: {
  theme?: Theme;
  children: ReactNode;
}) {
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}
