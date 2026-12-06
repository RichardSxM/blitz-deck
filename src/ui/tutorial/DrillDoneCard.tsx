/**
 * The drill done card (spec 0013 AC-12): names what is next ("Nice! Next up: Chains.") and waits
 * for Next, so a slow reader is never rushed. After the last drill it reads "You're ready. Let's
 * play for real!" and its Next starts the real match. On a first run that last card also shows
 * the tutorial's reward (spec 0015 AC-7): the XP bar at level 2 and the Glitch unlock card with
 * **Use Glitch**, before Next.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useCoach } from '@/stores/coachStore';
import type { AwardResult } from '@/stores/profileStore';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { Panel } from '@/ui/Panel';
import { LevelUp } from '@/ui/progress/AwardBlock';
import { restFill } from '@/ui/progress/reveal';
import { UnlockCard } from '@/ui/progress/UnlockCard';
import { useAwardReveal } from '@/ui/progress/useAwardReveal';
import { fill } from '@/ui/progress/words';
import { XpBar } from '@/ui/progress/XpBar';
import { color, progressWords, space, useScale, useTheme } from '@/ui/theme';

export function DrillDoneCard({ onNext }: { onNext: () => void }) {
  const scale = useScale();
  const theme = useTheme();
  const open = useCoach((s) => s.panel === 'drillDone');
  const line = useCoach((s) => s.doneLine);
  const last = useCoach((s) => s.lastDrill);
  const award = useCoach((s) => s.tutorialAward);
  if (!open) return null;
  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        styles.center,
        { backgroundColor: theme.table.vignette, paddingHorizontal: space[5] * scale },
      ]}
    >
      <View style={styles.full}>
        <Panel testID="drill-done">
          <GameText variant="heading" accessibilityRole="header">
            {line ?? ''}
          </GameText>
          {last && award !== null && <TutorialReward award={award} />}
          <Button
            variant="primary"
            label="Next"
            cue={last ? 'go' : 'tap'}
            testID="drill-next"
            onPress={onNext}
          />
        </Panel>
      </View>
    </View>
  );
}

/**
 * The same reveal as the result panel's award block, without the XP lines: **+40 XP**, the bar
 * filling to level 2 with its burst and cue, then the unlock cards one at a time (on a fresh
 * profile exactly one, Glitch).
 */
function TutorialReward({ award }: { award: AwardResult }) {
  const scale = useScale();
  const reveal = useAwardReveal(award, 0);
  const [shown, setShown] = useState(0);
  const card = reveal.cards ? award.unlocked[shown] : undefined;
  const more = shown + 1 < award.unlocked.length;
  return (
    <View testID="tutorial-award" style={{ gap: space[2] * scale }}>
      <GameText
        variant="heading"
        family="display"
        align="center"
        color={color.card.b.base}
        testID="tutorial-xp-total"
      >
        {fill(progressWords.total, { n: award.total })}
      </GameText>
      <LevelUp level={reveal.levelUp} testID="tutorial-level-up" />
      <XpBar
        xp={award.xpAfter}
        fill={reveal.fill ?? restFill(award.levelBefore, award.xpBefore)}
        fillKey={reveal.fillKey}
        testID="tutorial-xp-bar"
      />
      {card !== undefined && (
        <UnlockCard key={card} id={card} onNext={more ? () => setShown((n) => n + 1) : undefined} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  full: { width: '100%' },
});
