/**
 * Nova's coach bubble (spec 0013 AC-9): her name, the current line (dimmed while a watch step
 * keeps it), a blocked input's nudge, and Next on steps that wait for it. It sits at the top,
 * under the rival chips, or at the bottom of the table when the spotlit target is in the top
 * half, so it never covers the target. The fail line shows here too, with no Next.
 *
 * Nova has no face of her own (bots without a character show no emblem), so her name heads the
 * bubble.
 */
import { StyleSheet, View } from 'react-native';
import { useStore } from 'zustand';

import { useCoach } from '@/stores/coachStore';
import { useMatchStore } from '@/stores/matchStore';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { color, radius, space, useScale } from '@/ui/theme';

import { spotlightStore } from './spotlightTargets';

/** The bubble's top in design units: under the rival chips and the pause button. */
const BUBBLE_TOP = 140;
/** Its bottom gap when it sits low, over your hand. */
const BUBBLE_BOTTOM = space[4];

export function CoachBubble({ onNext }: { onNext: () => void }) {
  const scale = useScale();
  const panel = useCoach((s) => s.panel);
  const line = useCoach((s) => s.line);
  const dim = useCoach((s) => s.lineDim);
  const nudge = useCoach((s) => s.nudge);
  const showNext = useCoach((s) => s.showNext);
  const place = useStore(spotlightStore, (s) => s.place);
  // The pause overlay and the error panel sit under this layer, so the bubble steps aside.
  const covered = useMatchStore((s) => s.overlay === 'pause' || s.overlay === 'error');

  if (covered || line === null || (panel !== 'none' && panel !== 'fail')) return null;
  const failing = panel === 'fail';

  return (
    <View
      pointerEvents="box-none"
      testID="coach-bubble-slot"
      style={[
        styles.abs,
        { left: space[4] * scale, right: space[4] * scale },
        place === 'top' ? { top: BUBBLE_TOP * scale } : { bottom: BUBBLE_BOTTOM * scale },
      ]}
    >
      <View
        testID="coach-bubble"
        // With no Next to press, taps go through to the table under it, so the bubble never
        // blocks a target (a rival's chip while you aim a power).
        pointerEvents={showNext && !failing ? 'auto' : 'none'}
        style={{
          backgroundColor: color.ui.surface,
          borderColor: failing ? color.ui.warn : color.ui.surfaceEdge,
          borderWidth: 1,
          borderRadius: radius.panel * scale,
          padding: space[4] * scale,
          gap: space[2] * scale,
        }}
      >
        <GameText variant="label" color={color.ui.inkDim}>
          Nova
        </GameText>
        <GameText
          variant="body"
          color={dim && !failing ? color.ui.inkDim : color.ui.ink}
          testID="coach-line"
          accessibilityLiveRegion="polite"
        >
          {line}
        </GameText>
        {nudge !== null && !failing && (
          <GameText variant="caption" color={color.ui.warn} testID="coach-nudge">
            {nudge}
          </GameText>
        )}
        {showNext && !failing && (
          <View style={styles.next}>
            <Button variant="primary" label="Next" testID="coach-next" onPress={onNext} />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  next: { alignSelf: 'flex-end', minWidth: 120 },
});
