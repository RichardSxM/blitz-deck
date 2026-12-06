import { router } from 'expo-router';

import { goHome } from '@/ui/navigation';
import { SettingsScreen } from '@/ui/settings/SettingsScreen';
import { useMusicScene } from '@/ui/useMusicScene';

/** Swaps the sheet for the drill list, so its Done lands on Home (spec 0014 AC-5). */
function openHowToPlay() {
  router.replace({ pathname: '/tutorial', params: { replay: '1' } });
}

/** `/settings` (spec 0014 AC-2): the Settings sheet, presented as a form sheet in `_layout.tsx`. */
export default function SettingsSheet() {
  useMusicScene('menu');
  return <SettingsScreen onClose={goHome} onHowToPlay={openHowToPlay} />;
}
