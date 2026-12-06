/**
 * The draw pile and the discard (spec 0004, AC-2, AC-6). The draw pile is the draw control and
 * glows when drawing is legal. The discard shows the top card once its flight has landed.
 *
 * A tap on the draw pile is stamped at touch down on the UI thread and sent when the touch ends
 * as a tap (spec 0009 AC-5). A draw held for a slam window pulses the pile until it closes
 * (AC-15). Screen readers draw with the pile's activate action.
 */
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View, type AccessibilityActionEvent } from 'react-native';
import { GestureDetector, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { MatchRunner } from '@/match/runner';
import { Card } from '@/render/cards/Card';
import { useMatchStore } from '@/stores/matchStore';
import { color, radius, size, slamFx, useMotion, useScale, useStore } from '@/ui/theme';
import { useSpotlightTarget } from '@/ui/tutorial/spotlightTargets';

import { PILES, type Point } from './layout';
import type { Timeline } from './timeline';

const MD = size.card.md;
/** Cards drawn under the top of each pile, for depth. */
const DEPTH = 3;

function At({
  point,
  children,
  testID,
  spot,
}: {
  point: Point;
  children: ReactNode;
  testID?: string;
  /** Spec 0013 AC-8: the tutorial spotlight key. */
  spot?: string;
}) {
  const scale = useScale();
  const { setNode: spotRef, onLayout: spotLayout } = useSpotlightTarget(spot ?? null);
  const w = MD.width * scale;
  const h = MD.height * scale;
  return (
    <View
      ref={spotRef}
      onLayout={spotLayout}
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
  const heldDraw = useMatchStore((s) => s.held?.kind === 'draw');
  const shake = useSharedValue(0);
  const queued = useSharedValue(1);

  // Spec 0009 AC-15: a held draw pulses the pile (a steady dim under Reduce Motion).
  useEffect(() => {
    if (!heldDraw) {
      cancelAnimation(queued);
      queued.set(withTiming(1, motion.timing('quick')));
      return;
    }
    if (motion.reduced) {
      queued.set(slamFx.heldOpacity);
      return;
    }
    const half = { ...motion.timing('base'), duration: slamFx.pulseMs };
    queued.set(
      withRepeat(withSequence(withTiming(slamFx.heldOpacity, half), withTiming(1, half)), -1),
    );
    return () => cancelAnimation(queued);
  }, [heldDraw, motion, queued]);

  const downAt = useSharedValue(0);
  const draw = (stampMs: number) => runner.tapDraw(stampMs);
  const tap = useTapGesture({
    testID: 'draw-pile-tap',
    onBegin: () => {
      'worklet';
      downAt.set(performance.now());
    },
    onActivate: () => {
      'worklet';
      scheduleOnRN(draw, downAt.get());
    },
  });
  const onAction = (e: AccessibilityActionEvent) => {
    if (e.nativeEvent.actionName === 'activate') runner.tapDraw(performance.now());
  };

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
    opacity: queued.get(),
    transform: [{ translateX: shake.get() * scale }],
  }));

  const under = Math.min(DEPTH, Math.max(0, drawCount - 1));
  return (
    <At point={PILES.draw} spot="draw-pile">
      <GestureDetector gesture={tap}>
        <View
          testID="draw-pile"
          accessible
          accessibilityRole="button"
          accessibilityLabel={`Draw pile, ${drawCount} ${drawCount === 1 ? 'card' : 'cards'}`}
          accessibilityHint={canDraw ? 'Draws a card' : undefined}
          accessibilityActions={[{ name: 'activate' }]}
          onAccessibilityAction={onAction}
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
        </View>
      </GestureDetector>
    </At>
  );
}

function Discard({ timeline }: { timeline: Timeline }) {
  const scale = useScale();
  const { shown } = useStore(timeline.store);
  const chosen = shown.topColor ?? undefined;
  return (
    <At point={PILES.discard} testID="discard-pile" spot="discard-pile">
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
