/**
 * Nova's coach bubble (spec 0013 AC-9): her name, the current line (dimmed while a watch step
 * keeps it), a blocked input's nudge, and Next on steps that wait for it. Plain for now: it sits
 * at the top of the table; placement away from the spotlight comes with the spotlight (AC-8).
 * The fail line shows here too, with no Next.
 */
import { StyleSheet, View } from 'react-native';

import { useCoach } from '@/stores/coachStore';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { color, radius, space, useScale } from '@/ui/theme';

/** The bubble's top in design units: under the rival chips and the pause button. */
const BUBBLE_TOP = 140;

export function CoachBubble({ onNext }: { onNext: () => void }) {
  const scale = useScale();
  const panel = useCoach((s) => s.panel);
  const line = useCoach((s) => s.line);
  const dim = useCoach((s) => s.lineDim);
  const nudge = useCoach((s) => s.nudge);
  const showNext = useCoach((s) => s.showNext);

  if (line === null || (panel !== 'none' && panel !== 'fail')) return null;
  const failing = panel === 'fail';

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.abs,
        { left: space[4] * scale, right: space[4] * scale, top: BUBBLE_TOP * scale },
      ]}
    >
      <View
        testID="coach-bubble"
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
