import { useEffect } from 'react';

import { track } from '@/services/analytics';
import { CharacterPicker } from '@/ui/home/CharacterPicker';
import { goHome } from '@/ui/navigation';
import { useMusicScene } from '@/ui/useMusicScene';

/** `/characters` (spec 0008 AC-10): the picker, presented as a form sheet in `_layout.tsx`. */
export default function CharactersSheet() {
  useMusicScene('menu');
  // Spec 0017 AC-11: once per opening of the sheet.
  useEffect(() => track({ name: 'character_picker_opened' }), []);
  return <CharacterPicker onDone={goHome} />;
}
