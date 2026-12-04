import { router } from 'expo-router';

import { CharacterPicker } from '@/ui/home/CharacterPicker';

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** `/characters` (spec 0008 AC-10): the picker, presented as a form sheet in `_layout.tsx`. */
export default function CharactersSheet() {
  return <CharacterPicker onDone={close} />;
}
