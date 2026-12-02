/** The gallery's on screen jank meter: what `JankMonitor` measured, plus the effects tier. */
import { View } from 'react-native';

import { useEffectsTier, type JankStats } from '@/render/effects/tier';
import { Badge } from '@/ui/Badge';
import { GameText } from '@/ui/GameText';
import { color, space, useScale } from '@/ui/theme';

/** AC-13's bar: under 1% janky frames over 30 seconds of the stress scene. */
const TARGET_PCT = 1;
const TARGET_SECONDS = 30;

export function JankMeter({ stats }: { stats: JankStats | null }) {
  const scale = useScale();
  const tier = useEffectsTier();
  const passing =
    stats !== null && stats.totalSeconds >= TARGET_SECONDS && stats.totalJankPct < TARGET_PCT;
  const text = stats
    ? `${stats.fps} fps · window ${stats.windowJankPct}% · total ${stats.totalJankPct}% over ${stats.totalSeconds}s`
    : 'Measuring…';

  return (
    <View
      testID="jank-meter"
      accessible
      accessibilityLabel={`Jank meter. ${text}. Effects tier ${tier}.`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space[2] * scale,
        flexWrap: 'wrap',
      }}
    >
      <GameText variant="caption" fixed tabular color={color.ui.ink} testID="jank-stats">
        {text}
      </GameText>
      <Badge label={`tier ${tier}`} tone={tier === 'high' ? 'brand' : 'warn'} testID="tier-badge" />
      {stats !== null && stats.totalSeconds >= TARGET_SECONDS && (
        <Badge
          label={passing ? 'under 1%: pass' : 'over 1%: fail'}
          tone={passing ? 'success' : 'danger'}
          testID="jank-verdict"
        />
      )}
    </View>
  );
}
