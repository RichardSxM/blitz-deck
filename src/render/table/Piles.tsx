/**
 * The draw pile and the discard (spec 0004, AC-2, AC-6). The draw pile is the draw control and
 * glows when drawing is legal. The discard shows the top card once its flight has landed.
 */
import { useEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import type { MatchRunner } from '@/match/runner';
import { Card } from '@/render/cards/Card';
import { useMatchStore } from '@/stores/matchStore';
import { color, radius, size, useMotion, useScale, useStore } from '@/ui/theme';

import { PILES, type Point } from './layout';
import type { Timeline } from './timeline';

const MD = size.card.md;
/** Cards drawn under the top of each pile, for depth. */
const DEPTH = 3;

function At({ point, children, testID }: { point: Point; children: ReactNode; testID?: string }) {
  const scale = useScale();
  const w = MD.width * scale;
  const h = MD.height * scale;
  return (
    <View
      testID={testID}
      pointerEvents="box-none"
      style={[
        styles.abs,
        { left: point.x * scale - w / 2, top: point.y * scale - h / 2, width: w, height: h },
      ]}
    >
      {children}
    </View>
  );
}

function EmptySlot() {
  const scale = useScale();
  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        {
          borderRadius: radius.card.md * scale,
          borderWidth: scale,
          borderColor: color.ui.surfaceEdge,
          borderStyle: 'dashed',
          opacity: 0.6,
        },
      ]}
    />
  );
}

function DrawPile({ runner }: { runner: MatchRunner }) {
  const scale = useScale();
  const motion = useMotion();
  const drawCount = useMatchStore((s) => s.view?.drawCount ?? 0);
  const canDraw = useMatchStore((s) => s.hints?.canDraw ?? false);
  const shake = useSharedValue(0);

  useEffect(
    () =>
      runner.onShake((target) => {
        if (target !== 'draw' || motion.reduced) return;
        const quick = motion.timing('instant');
        shake.set(withSequence(withTiming(-6, quick), withTiming(6, quick), withTiming(0, quick)));
      }),
    [runner, motion, shake],
  );

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shake.get() * scale }],
  }));

  const under = Math.min(DEPTH, Math.max(0, drawCount - 1));
  return (
    <At point={PILES.draw}>
      <Pressable
        testID="draw-pile"
        accessibilityRole="button"
        accessibilityLabel={`Draw pile, ${drawCount} ${drawCount === 1 ? 'card' : 'cards'}`}
        accessibilityHint={canDraw ? 'Draws a card' : undefined}
        onPress={() => runner.tapDraw(performance.now())}
        style={StyleSheet.absoluteFill}
      >
        <Animated.View style={[StyleSheet.absoluteFill, shakeStyle]} pointerEvents="none">
          {drawCount === 0 ? (
            <EmptySlot />
          ) : (
            <>
              {Array.from({ length: under }, (_, i) => (
                <View
                  key={i}
                  style={[
                    StyleSheet.absoluteFill,
                    { transform: [{ translateY: (under - i) * 2 * scale }] },
                  ]}
                >
                  <Card
                    cardId={0}
                    faceUp={false}
                    size="md"
                    state="rest"
                    testID={`draw-pile-under-${i}`}
                  />
                </View>
              ))}
              <Card
                cardId={0}
                faceUp={false}
                size="md"
                state={canDraw ? 'playable' : 'rest'}
                testID="draw-pile-top"
              />
            </>
          )}
        </Animated.View>
      </Pressable>
    </At>
  );
}

function Discard({ timeline }: { timeline: Timeline }) {
  const scale = useScale();
  const { shown } = useStore(timeline.store);
  const chosen = shown.topColor ?? undefined;
  return (
    <At point={PILES.discard} testID="discard-pile">
      {shown.topCard === null ? (
        <EmptySlot />
      ) : (
        <>
          {shown.underCard !== null && (
            <View
              style={[
                StyleSheet.absoluteFill,
                { transform: [{ rotateZ: '-8deg' }, { translateX: -3 * scale }] },
              ]}
            >
              <Card cardId={shown.underCard} faceUp size="md" state="rest" testID="discard-under" />
            </View>
          )}
          <Card
            key={shown.topCard}
            cardId={shown.topCard}
            faceUp
            size="md"
            state="rest"
            chosenColor={chosen}
            testID={`card-${shown.topCard}`}
          />
        </>
      )}
    </At>
  );
}

export function Piles({ runner, timeline }: { runner: MatchRunner; timeline: Timeline }) {
  return (
    <>
      <DrawPile runner={runner} />
      <Discard timeline={timeline} />
    </>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
});
