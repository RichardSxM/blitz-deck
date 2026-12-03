/**
 * Your hand (spec 0004, AC-3 to AC-6): auto sorted, one fanned row or staggered rows, every card
 * playable by a tap or an upward flick. Each card slides to its slot on the UI thread; a card
 * drawn from the pile makes the flight itself when it mounts, and while it waits on Keep it sits
 * raised. Taps and flicks are stamped on the JS thread the moment they arrive (AC-16).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { CardId } from '@/engine';
import type { MatchRunner } from '@/match/runner';
import { Card } from '@/render/cards/Card';
import { useMatchStore } from '@/stores/matchStore';
import {
  animateTo,
  hand as handTokens,
  size,
  useMotion,
  useScale,
  useStore,
  type CardStateName,
} from '@/ui/theme';

import { DRAWN_RAISE, handSlots, sortHand, type Slot } from './layout';
import type { Timeline } from './timeline';

const MD = size.card.md;
const SHAKE = 6;

/**
 * Upward flick (AC-5), in points: the pan starts once the finger moves up `start`, and plays
 * on release past `distance` or faster than `velocity` upward. Sideways drags fail, so they
 * never steal a tap on a neighbor.
 */
const FLICK = { start: 12, distance: 48, velocity: 650, sideways: 28 } as const;

interface HandCardProps {
  cardId: CardId;
  slot: Slot;
  order: number;
  state: CardStateName;
  shakeToken: number;
  timeline: Timeline;
  onTap: (cardId: CardId) => void;
}

function HandCard({ cardId, slot, order, state, shakeToken, timeline, onTap }: HandCardProps) {
  const scale = useScale();
  const motion = useMotion();
  // Read once on mount: a card dealt or drawn into the hand starts at the pile.
  const [arrival] = useState(() => timeline.arrivalFor(cardId));
  const start = arrival?.from ?? slot;
  const x = useSharedValue(start.x);
  const y = useSharedValue(start.y);
  const rotate = useSharedValue(arrival ? 0 : slot.rotate);
  const opacity = useSharedValue(arrival ? 0 : 1);
  const shake = useSharedValue(0);
  /** Finger lift during a flick, in points (zero or negative). */
  const lift = useSharedValue(0);
  /** 1 once this touch became a drag, so the press it ends never also counts as a tap. */
  const dragged = useSharedValue(0);
  const arrived = useRef(arrival === undefined);

  const settleBack = motion.spring('snappy');
  const pan = usePanGesture({
    activeOffsetY: -FLICK.start,
    failOffsetX: [-FLICK.sideways, FLICK.sideways],
    onBegin: () => {
      'worklet';
      dragged.set(0);
    },
    onActivate: () => {
      'worklet';
      dragged.set(1);
    },
    onUpdate: (e) => {
      'worklet';
      lift.set(Math.min(0, e.translationY));
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.translationY <= -FLICK.distance || e.velocityY <= -FLICK.velocity) {
        scheduleOnRN(onTap, cardId);
      }
      lift.set(animateTo(0, settleBack));
    },
  });

  const onPress = () => {
    if (dragged.get() === 1) return;
    onTap(cardId);
  };

  useEffect(() => {
    if (!arrived.current && arrival) {
      arrived.current = true;
      const now = performance.now();
      const delay = Math.max(0, arrival.startMs - now);
      const duration = Math.max(16, arrival.endMs - Math.max(arrival.startMs, now));
      const config = { ...motion.timing('base'), duration };
      opacity.set(withDelay(delay, withTiming(1, { duration: 0 })));
      x.set(withDelay(delay, withTiming(slot.x, config)));
      y.set(withDelay(delay, withTiming(slot.y, config)));
      rotate.set(withDelay(delay, withTiming(slot.rotate, config)));
      return;
    }
    const spring = motion.spring('snappy');
    x.set(animateTo(slot.x, spring));
    y.set(animateTo(slot.y, spring));
    rotate.set(animateTo(slot.rotate, spring));
  }, [slot.x, slot.y, slot.rotate, arrival, motion, x, y, rotate, opacity]);

  useEffect(() => {
    if (shakeToken === 0 || motion.reduced) return;
    const quick = motion.timing('instant');
    shake.set(
      withSequence(
        withTiming(-SHAKE, quick),
        withTiming(SHAKE, quick),
        withTiming(-SHAKE / 2, quick),
        withTiming(0, quick),
      ),
    );
  }, [shakeToken, motion, shake]);

  const w = MD.width * scale;
  const h = MD.height * scale;
  const style = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [
      { translateX: (x.get() + shake.get()) * scale - w / 2 },
      { translateY: y.get() * scale - h / 2 + lift.get() },
      { rotateZ: `${rotate.get()}deg` },
    ],
  }));

  return (
    <Animated.View style={[styles.card, { width: w, height: h, zIndex: order }, style]}>
      <GestureDetector gesture={pan}>
        <Pressable accessible={false} onPress={onPress} style={StyleSheet.absoluteFill}>
          <Card cardId={cardId} faceUp size="md" state={state} testID={`card-${cardId}`} />
        </Pressable>
      </GestureDetector>
    </Animated.View>
  );
}

export function Hand({ runner, timeline }: { runner: MatchRunner; timeline: Timeline }) {
  const view = useMatchStore((s) => s.view);
  const hints = useMatchStore((s) => s.hints);
  // Rematch can deal the same card ids again: the generation in the key replays the deal.
  const generation = useStore(timeline.store).generation;
  const [shake, setShake] = useState<{ id: CardId; n: number } | null>(null);

  useEffect(
    () =>
      runner.onShake((target) => {
        if (target !== 'draw') setShake((prev) => ({ id: target, n: (prev?.n ?? 0) + 1 }));
      }),
    [runner],
  );

  const order = useMemo(() => sortHand(view?.hand ?? []), [view?.hand]);
  const slots = useMemo(() => handSlots(order.length), [order.length]);
  if (!view) return null;

  const yours = view.current === 0;
  const deciding = view.turn.stage === 'choose' || view.turn.stage === 'drawnDecision';
  const playable = new Set(yours && deciding ? (hints?.playable ?? []) : []);
  // AC-6: the drawn card waiting on Keep sits raised above its slot, drawn on top.
  const raised = yours && view.turn.stage === 'drawnDecision' ? view.drawnCard : null;
  const onTap = (cardId: CardId) => runner.tapCard(cardId, performance.now());

  return (
    <View
      style={[StyleSheet.absoluteFill, { opacity: yours ? 1 : handTokens.idleOpacity }]}
      pointerEvents="box-none"
      testID="hand"
    >
      {order.map((cardId, i) => {
        const base = slots[i];
        if (!base) return null;
        const up = cardId === raised;
        const slot = up ? { ...base, y: base.y - DRAWN_RAISE, rotate: 0 } : base;
        return (
          <HandCard
            key={`${generation}-${cardId}`}
            cardId={cardId}
            slot={slot}
            order={up ? order.length : i}
            state={playable.has(cardId) ? 'playable' : 'rest'}
            shakeToken={shake?.id === cardId ? shake.n : 0}
            timeline={timeline}
            onTap={onTap}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { position: 'absolute', left: 0, top: 0 },
});
