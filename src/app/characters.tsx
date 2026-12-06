import { CharacterPicker } from '@/ui/home/CharacterPicker';
import { goHome } from '@/ui/navigation';
import { useMusicScene } from '@/ui/useMusicScene';

/** `/characters` (spec 0008 AC-10): the picker, presented as a form sheet in `_layout.tsx`. */
export default function CharactersSheet() {
  useMusicScene('menu');
  return <CharacterPicker onDone={goHome} />;
}
