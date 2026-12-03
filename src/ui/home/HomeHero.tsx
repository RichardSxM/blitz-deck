/**
 * The home hero (spec 0006, AC-1, AC-7, AC-9): the BLITZ DECK wordmark over a fan of three
 * cards. On the first home render of the app process the cards rise and fan out, then the
 * wordmark lights (560 ms, UI thread); every later visit starts settled. Under Reduce Motion
 * the whole hero fades in once on `quick`. The settled frame equals the static render, and the
 * entrance never blocks input (it only animates opacity and transforms).
 */
import { useEffect, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import type { CardId, Color } from '@/engine';
import { Card } from '@/render/cards/Card';
import { GameText } from '@/ui/GameText';
import {
  motion as motionTokens,
  size as sizes,
  space,
  useMotion,
  useScale,
  useTheme,
  type CardSize,
  type DurationName,
} from '@/ui/theme';

/** The fan, left to right: Magenta 7, a Prism shown as Cyan, Lime +2 (spec 0006, Hero). */
export const HERO_CARDS: readonly { id: CardId; chosenColor?: Color; angle: number }[] = [
  { id: 12, angle: -8 },
  { id: 96, chosenColor: 'b', angle: 0 },
  { id: 88, angle: 8 },
];

/** Neighbours overlap by 40% of a card's width; outer cards sit 6% of its height lower. */
const OVERLAP = 0.4;
const OUTER_DROP = 0.06;
const RISE = 24; // design units
/** Windows at least this tall get `lg` cards, smaller ones (the SE) get `md`. */
const LG_MIN_HEIGHT = 700;

export interface IntroPlan {
  kind: 'fan' | 'fade';
  /** Start delays of the three cards (fan) in ms. */
  cardDelays: readonly number[];
  card: DurationName;
  /** When the wordmark starts lighting (fan), in ms. */
  wordmarkDelay: number;
  wordmark: DurationName;
}

/** What the entrance runs (spec 0006, Entrance). A fade is the Reduce Motion version. */
export function introPlan(reduced: boolean): IntroPlan {
  if (reduced) {
    return { kind: 'fade', cardDelays: [], card: 'quick', wordmarkDelay: 0, wordmark: 'quick' };
  }
  const cardDelays = [0, 80, 160];
  const lastCardEnd = (cardDelays.at(-1) ?? 0) + motionTokens.duration.base;
  return { kind: 'fan', cardDelays, card: 'base', wordmarkDelay: lastCardEnd, wordmark: 'quick' };
}

// The entrance plays once per app process, so the flag lives in the module, not in a store.
let introPlayed = false;

/** True once the entrance has started in this process. */
export function hasIntroPlayed(): boolean {
  return introPlayed;
}

/** Test hook: makes the next home render play the entrance again. */
export function resetIntroForTests(): void {
  introPlayed = false;
}

export function HomeHero() {
  const scale = useScale();
  const theme = useTheme();
  const motion = useMotion();
  const { height: windowHeight } = useWindowDimensions();
  const cardSize: CardSize = windowHeight >= LG_MIN_HEIGHT ? 'lg' : 'md';
  const { width, height } = sizes.card[cardSize];
  const w = width * scale;
  const h = height * scale;

  // Read once per mount: a later visit in the same process starts settled.
  const [playIntro] = useState(() => !introPlayed);
  const start = playIntro ? 0 : 1;
  const card0 = useSharedValue(start);
  const card1 = useSharedValue(start);
  const card2 = useSharedValue(start);
  const wordmark = useSharedValue(start);
  const fade = useSharedValue(start);

  useEffect(() => {
    if (!playIntro) return;
    introPlayed = true;
    const plan = introPlan(motion.reduced);
    if (plan.kind === 'fade') {
      for (const v of [card0, card1, card2, wordmark]) v.set(1);
      fade.set(withTiming(1, motion.timing(plan.wordmark)));
      return;
    }
    fade.set(1);
    [card0, card1, card2].forEach((v, i) =>
      v.set(withDelay(plan.cardDelays[i] ?? 0, withTiming(1, motion.timing(plan.card)))),
    );
    wordmark.set(withDelay(plan.wordmarkDelay, withTiming(1, motion.timing(plan.wordmark))));
  }, [playIntro, motion, card0, card1, card2, wordmark, fade]);

  const heroStyle = useAnimatedStyle(() => ({ opacity: fade.get() }));
  const wordmarkStyle = useAnimatedStyle(() => ({ opacity: wordmark.get() }));

  const step = w * (1 - OVERLAP);
  const progress = [card0, card1, card2];
  // Draw the outer cards first so the center card sits on top.
  const drawOrder = [0, 2, 1];

  return (
    <Animated.View style={[styles.hero, { gap: space[5] * scale }, heroStyle]}>
      <Animated.View style={wordmarkStyle}>
        <GameText
          variant="hero"
          color={theme.cardBack.logo}
          glow={{ color: theme.cardBack.logo, radius: 12 }}
          accessibilityRole="header"
          testID="home-wordmark"
          style={styles.wordmark}
        >
          BLITZ DECK
        </GameText>
      </Animated.View>
      {/* Decoration only. Each Card speaks its own label, so the wrapper hides them all. */}
      <View
        testID="hero-fan"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        style={{ width: w + step * 2, height: h * (1 + OUTER_DROP) }}
      >
        {drawOrder.map((slot) => {
          const hero = HERO_CARDS[slot];
          const value = progress[slot];
          if (!hero || !value) return null;
          return (
            <HeroCard
              key={slot}
              slot={slot}
              cardId={hero.id}
              chosenColor={hero.chosenColor}
              angle={hero.angle}
              size={cardSize}
              left={step * slot}
              top={slot === 1 ? 0 : h * OUTER_DROP}
              rise={RISE * scale}
              progress={value}
            />
          );
        })}
      </View>
    </Animated.View>
  );
}

function HeroCard({
  slot,
  cardId,
  chosenColor,
  angle,
  size,
  left,
  top,
  rise,
  progress,
}: {
  slot: number;
  cardId: CardId;
  chosenColor?: Color;
  angle: number;
  size: CardSize;
  left: number;
  top: number;
  rise: number;
  progress: SharedValue<number>;
}) {
  // Settled (progress 1): no rise, full opacity, the card's own angle.
  const style = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      opacity: p,
      transform: [{ translateY: (1 - p) * rise }, { rotate: `${angle * p}deg` }],
    };
  });
  return (
    <Card
      cardId={cardId}
      faceUp
      size={size}
      state="rest"
      chosenColor={chosenColor}
      testID={`hero-card-${slot}`}
      style={[styles.abs, { left, top }, style]}
    />
  );
}

const styles = StyleSheet.create({
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  wordmark: { letterSpacing: 4 },
  abs: { position: 'absolute' },
});
