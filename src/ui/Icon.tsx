/**
 * `Icon`: UI control icons from Phosphor (MIT). Only the names below are allowed, and each is
 * imported on its own (never from the package root) so the bundle carries only these ten.
 * Decorative by default: the control around it carries the accessible label.
 */
import type { IconWeight } from 'phosphor-react-native';
import { ArrowClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowClockwise';
import { ArrowLeftIcon } from 'phosphor-react-native/src/icons/ArrowLeft';
import { GearSixIcon } from 'phosphor-react-native/src/icons/GearSix';
import { PauseIcon } from 'phosphor-react-native/src/icons/Pause';
import { PlayIcon } from 'phosphor-react-native/src/icons/Play';
import { QuestionIcon } from 'phosphor-react-native/src/icons/Question';
import { SpeakerHighIcon } from 'phosphor-react-native/src/icons/SpeakerHigh';
import { SpeakerSlashIcon } from 'phosphor-react-native/src/icons/SpeakerSlash';
import { TrophyIcon } from 'phosphor-react-native/src/icons/Trophy';
import { XIcon } from 'phosphor-react-native/src/icons/X';
import { View } from 'react-native';

import { color as palette, useScale } from '@/ui/theme';

const ICONS = {
  Pause: PauseIcon,
  Play: PlayIcon,
  X: XIcon,
  ArrowLeft: ArrowLeftIcon,
  GearSix: GearSixIcon,
  SpeakerHigh: SpeakerHighIcon,
  SpeakerSlash: SpeakerSlashIcon,
  ArrowClockwise: ArrowClockwiseIcon,
  Question: QuestionIcon,
  Trophy: TrophyIcon,
} as const;

export type IconName = keyof typeof ICONS;
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

export function Icon({
  name,
  size = 24,
  weight = 'bold',
  color = palette.ui.ink,
}: {
  name: IconName;
  /** Design units. */
  size?: number;
  weight?: IconWeight;
  color?: string;
}) {
  const scale = useScale();
  const Glyph = ICONS[name];
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Glyph size={size * scale} weight={weight} color={color} />
    </View>
  );
}
