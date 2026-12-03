/**
 * The swappable theme seam (AC-12). Table background, grid, vignette and card back read only
 * from the active theme, so a new table theme (#16) needs no component edits.
 */
import { createContext, useContext, type ReactNode } from 'react';

import { themes, type Theme, type ThemeName } from './tokens';

const ThemeContext = createContext<Theme>(themes.neonGrid);

export function ThemeProvider({
  name = 'neonGrid',
  children,
}: {
  name?: ThemeName;
  children: ReactNode;
}) {
  return <ThemeContext.Provider value={themes[name]}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}
