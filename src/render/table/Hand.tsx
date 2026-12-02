/**
 * Your hand (spec 0004, AC-3 to AC-5): auto sorted, one fanned row, every card tappable. Each
 * card slides to its slot on the UI thread; a card drawn from the pile makes the flight itself
 * when it mounts. Taps are stamped on the JS thread the moment they arrive (AC-16).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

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

import { handSlots, sortHand, type Slot } from './layout';
import type { Timeline } from './timeline';

const MD = size.card.md;
const SHAKE = 6;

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
  const arrived = useRef(arrival === undefined);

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
      { translateY: y.get() * scale - h / 2 },
      { rotateZ: `${rotate.get()}deg` },
    ],
  }));

  return (
    <Animated.View style={[styles.card, { width: w, height: h, zIndex: order }, style]}>
      <Pressable accessible={false} onPress={() => onTap(cardId)} style={StyleSheet.absoluteFill}>
        <Card cardId={cardId} faceUp size="md" state={state} testID={`card-${cardId}`} />
      </Pressable>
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
  const onTap = (cardId: CardId) => runner.tapCard(cardId, performance.now());

  return (
    <View
      style={[StyleSheet.absoluteFill, { opacity: yours ? 1 : handTokens.idleOpacity }]}
      pointerEvents="box-none"
      testID="hand"
    >
      {order.map((cardId, i) => {
        const slot = slots[i];
        if (!slot) return null;
        return (
          <HandCard
            key={`${generation}-${cardId}`}
            cardId={cardId}
            slot={slot}
            order={i}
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
