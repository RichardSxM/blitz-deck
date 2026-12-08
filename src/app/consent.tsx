import { ConsentCard } from '@/ui/privacy/ConsentCard';
import { goHome } from '@/ui/navigation';
import { useMusicScene } from '@/ui/useMusicScene';

/** `/consent` (spec 0017 AC-1): the first launch consent card, a full screen modal. */
export default function ConsentRoute() {
  // The menu music keeps playing under the card.
  useMusicScene('menu');
  return <ConsentCard onDone={goHome} />;
}
