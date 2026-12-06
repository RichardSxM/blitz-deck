/**
 * Where the equipped looks apply (spec 0015 AC-14). The equipped card back shows everywhere a
 * card back shows, so `EquippedBackProvider` sits at the root with the Neon Grid table. The
 * equipped table shows only on the match and tutorial tables, so those two screens nest
 * `EquippedTableProvider`, which keeps the current back and swaps in the equipped table. Home,
 * Settings, the picker and Profile keep the Neon Grid brand background.
 */
import type { ReactNode } from 'react';

import { useProfile } from '@/stores/profileStore';
import { composeTheme, ThemeProvider } from '@/ui/theme';

export function EquippedBackProvider({ children }: { children: ReactNode }) {
  const back = useProfile((s) => s.equipped.cardBack);
  return <ThemeProvider theme={composeTheme(back, 'neonGrid')}>{children}</ThemeProvider>;
}

export function EquippedTableProvider({ children }: { children: ReactNode }) {
  const back = useProfile((s) => s.equipped.cardBack);
  const table = useProfile((s) => s.equipped.table);
  return <ThemeProvider theme={composeTheme(back, table)}>{children}</ThemeProvider>;
}
