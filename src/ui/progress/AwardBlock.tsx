/**
 * What a match earned (spec 0015 AC-8, AC-9), shown on the result panel below the stats. The
 * reveal: the XP lines tick in one by one (then the multiplier line), **+N XP** lands, the bar
 * fills from the old total to the new one (one fill per level gained, each ending in a burst,
 * "Level N!", the level up cue and the success haptic), then the unlock cards come one at a
 * time. Rematch and Home stay live and close it at any step. Under Reduce Motion it opens in
 * its final state. A screen reader hears one announcement for the whole award.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { unlocksBetween } from '@/match/progression';
import type { AwardResult } from '@/stores/profileStore';
import { GameText } from '@/ui/GameText';
import { animateTo, color, progressWords, space, useMotion, useScale } from '@/ui/theme';

import { bonusSplit, restFill } from './reveal';
import { UnlockCard } from './UnlockCard';
import { useAwardReveal } from './useAwardReveal';
import { fill, lineLabel, multiplierLabel } from './words';
import { XpBar } from './XpBar';

/**
 * `appended` (spec 0018 AC-6): the reward ad's bonus was added to an award already shown. The
 * old lines stay as they were, the `adBonus` line and the new total come in, the bar fills from
 * the old total, and only the unlocks the bonus newly crossed show.
 */
export function AwardBlock({
  award,
  appended = false,
}: {
  award: AwardResult;
  appended?: boolean;
}) {
  const scale = useScale();
  const split = appended ? bonusSplit(award) : null;
  const baseLines = split ? award.lines.slice(0, -1) : award.lines;
  const bonusLine = split ? award.lines[award.lines.length - 1] : undefined;
  const multiplier = multiplierLabel(award.multiplier);
  const lineCount = baseLines.length + (multiplier !== null ? 1 : 0);
  const reveal = useAwardReveal(award, lineCount, split !== null);
  const [shown, setShown] = useState(0);
  const cardList = split
    ? unlocksBetween(split.levelFrom, award.levelAfter).filter((id) => award.unlocked.includes(id))
    : award.unlocked;
  const card = reveal.cards ? cardList[shown] : undefined;

  return (
    <View testID="award-block" style={{ gap: space[2] * scale }}>
      <View style={[styles.lines, { columnGap: space[3] * scale }]}>
        {baseLines.slice(0, reveal.lines).map((line) => (
          <XpRow
            key={line.key}
            label={lineLabel(line)}
            value={`+${line.xp}`}
            testID={`xp-line-${line.key}`}
          />
        ))}
        {multiplier !== null && reveal.lines > baseLines.length && (
          <XpRow label={multiplier} value="" testID="xp-line-multiplier" />
        )}
        {bonusLine !== undefined && reveal.bonus && (
          <XpRow
            label={lineLabel(bonusLine)}
            value={`+${bonusLine.xp}`}
            testID={`xp-line-${bonusLine.key}`}
          />
        )}
      </View>
      <Pop show={reveal.total} popKey={reveal.totalKey}>
        <GameText
          variant="heading"
          family="display"
          align="center"
          color={color.card.b.base}
          testID="xp-total"
        >
          {fill(progressWords.total, {
            // Appended: the old total until the bonus total lands.
            n: split && reveal.totalKey === 0 ? award.total - split.bonusXp : award.total,
          })}
        </GameText>
      </Pop>
      <LevelUp level={reveal.levelUp} testID="xp-level-up" />
      <XpBar
        xp={award.xpAfter}
        fill={
          reveal.fill ??
          (split
            ? restFill(split.levelFrom, split.xpFrom)
            : restFill(award.levelBefore, award.xpBefore))
        }
        fillKey={reveal.fillKey}
        testID="result-xp-bar"
      />
      {card !== undefined && (
        // Next on the last card closes the cards; Rematch and Home stay live throughout.
        <UnlockCard key={card} id={card} onNext={() => setShown((n) => n + 1)} />
      )}
    </View>
  );
}

/** "Level N!", popping in again for each level the reveal reaches. */
export function LevelUp({ level, testID }: { level: number | null; testID: string }) {
  if (level === null) return null;
  return (
    <Pop show popKey={level}>
      <GameText
        variant="heading"
        family="display"
        align="center"
        color={color.ui.success}
        testID={testID}
      >
        {fill(progressWords.levelUp, { l: level })}
      </GameText>
    </Pop>
  );
}

/**
 * Shows its child with a small spring swell when `show` turns true or `popKey` changes. Takes
 * no space before it shows, so the panel grows as the reveal lands, like a ticker.
 */
function Pop({ show, popKey, children }: { show: boolean; popKey: number; children: ReactNode }) {
  const motion = useMotion();
  const grow = useSharedValue(motion.reduced ? 1 : 0);

  useEffect(() => {
    if (!show) return;
    if (motion.reduced) {
      grow.set(1);
      return;
    }
    grow.set(0);
    grow.set(animateTo(1, motion.spring('bouncy')));
    return () => cancelAnimation(grow);
  }, [show, popKey, motion, grow]);

  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, grow.get() * 2),
    transform: [{ scale: 0.7 + 0.3 * grow.get() }],
  }));

  if (!show) return null;
  return <Animated.View style={style}>{children}</Animated.View>;
}

function XpRow({ label, value, testID }: { label: string; value: string; testID: string }) {
  const motion = useMotion();
  const enter = useSharedValue(motion.reduced ? 1 : 0);
  useEffect(() => {
    if (motion.reduced) return;
    enter.set(withTiming(1, motion.timing('quick')));
    return () => cancelAnimation(enter);
  }, [motion, enter]);
  const style = useAnimatedStyle(() => ({
    opacity: enter.get(),
    transform: [{ translateY: (1 - enter.get()) * 6 }],
  }));
  return (
    <Animated.View
      accessible
      accessibilityLabel={value ? `${label}, ${value} XP` : label}
      testID={testID}
      style={[styles.row, style]}
    >
      <GameText variant="caption" color={color.ui.inkDim}>
        {label}
      </GameText>
      {value !== '' && (
        <GameText variant="caption" tabular>
          {` ${value}`}
        </GameText>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  lines: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  row: { flexDirection: 'row' },
});
