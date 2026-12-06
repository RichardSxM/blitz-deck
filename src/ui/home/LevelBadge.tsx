/**
 * The Home level badge (spec 0015 AC-10): a round badge at the top left inside the safe area,
 * mirroring the settings gear. Your level sits inside a thin XP ring. While you have unseen
 * unlocks it carries a NEW dot, and its label says "new unlocks" too, so it never reads by
 * color alone. A tap opens `/profile`.
 */
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { progressOf } from '@/match/progression';
import { useProfile } from '@/stores/profileStore';
import { GameText } from '@/ui/GameText';
import { playPressCue } from '@/ui/pressCue';
import { badgeLabel } from '@/ui/progress/words';
import { color, size, useScale } from '@/ui/theme';

const STROKE = 2.5;
const DOT = 10;

export function LevelBadge({
  onPress,
  style,
}: {
  onPress: () => void;
  style: { top: number; left: number };
}) {
  const scale = useScale();
  const xp = useProfile((s) => s.xp);
  const fresh = useProfile((s) => s.fresh.length > 0);
  const p = progressOf(xp);
  const side = Math.max(size.hit.min, size.hit.min * scale);
  const r = (side - STROKE * scale) / 2;
  const around = 2 * Math.PI * r;
  const share = p.needed > 0 ? p.into / p.needed : 0;

  return (
    <Pressable
      testID="profile-button"
      accessibilityRole="button"
      accessibilityLabel={badgeLabel(xp, fresh)}
      onPress={() => {
        playPressCue('tap');
        onPress();
      }}
      style={({ pressed }) => [
        styles.badge,
        style,
        { width: side, height: side, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Svg width={side} height={side} style={StyleSheet.absoluteFill}>
        <Circle
          cx={side / 2}
          cy={side / 2}
          r={r}
          stroke={color.ui.surfaceEdge}
          strokeOpacity={0.45}
          strokeWidth={STROKE * scale}
          fill={color.ui.surface}
        />
        <Circle
          cx={side / 2}
          cy={side / 2}
          r={r}
          stroke={color.card.b.base}
          strokeWidth={STROKE * scale}
          strokeLinecap="round"
          strokeDasharray={`${around * share} ${around}`}
          fill="none"
          transform={`rotate(-90 ${side / 2} ${side / 2})`}
        />
      </Svg>
      <GameText variant="label" family="display" tabular testID="profile-level">
        {String(p.level)}
      </GameText>
      {fresh && (
        <View
          testID="profile-new-dot"
          style={[
            styles.dot,
            {
              width: DOT * scale,
              height: DOT * scale,
              borderRadius: (DOT * scale) / 2,
              backgroundColor: color.ui.warn,
              borderColor: color.ui.cardBody,
              borderWidth: 1.5 * scale,
            },
          ]}
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 0, right: 0 },
});
