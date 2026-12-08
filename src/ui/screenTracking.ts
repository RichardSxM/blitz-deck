// Spec 0017 AC-11: `$screen` for five screens, sent from the root layout whenever the path or the
// `replay` param changes. Dev only routes, `/match`, `/consent` and the first run `/tutorial` map
// to nothing and send nothing. The first `home` after a yes goes out on the way back from
// `/consent` (the path changes from `/consent` to `/`).

import { useGlobalSearchParams, usePathname } from 'expo-router';
import { useEffect } from 'react';

import { screen, type ScreenName } from '@/services/analytics';

/** The fixed route table. `replay` is the `/tutorial` param (`'1'` is the drill list). */
export function screenFor(pathname: string, replay: string | undefined): ScreenName | null {
  switch (pathname) {
    case '/':
      return 'home';
    case '/profile':
      return 'profile';
    case '/settings':
      return 'settings';
    case '/characters':
      return 'characters';
    case '/tutorial':
      return replay === '1' ? 'how_to_play' : null;
    default:
      return null;
  }
}

export function useScreenTracking(): void {
  const pathname = usePathname();
  const { replay } = useGlobalSearchParams<{ replay?: string }>();
  const param = typeof replay === 'string' ? replay : undefined;

  useEffect(() => {
    const name = screenFor(pathname, param);
    if (name) screen(name);
  }, [pathname, param]);
}
