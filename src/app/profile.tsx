import { goHome } from '@/ui/navigation';
import { ProfileScreen } from '@/ui/profile/ProfileScreen';
import { useMusicScene } from '@/ui/useMusicScene';

/** `/profile` (spec 0015 AC-11): a full screen stack route with the default fade. */
export default function ProfileRoute() {
  useMusicScene('menu');
  return <ProfileScreen onClose={goHome} />;
}
