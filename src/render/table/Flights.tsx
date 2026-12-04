/**
 * Cards in flight between the piles, the fans and your hand. Each flight is one progress value
 * animated on the UI thread from its start to its landing time; React only spawns and removes
 * flights, at move speed (spec 0004, AC-9). A flight marked `fadeWhenReduced` (the slam snap)
 * fades in at the pile under Reduce Motion instead (spec 0009 AC-13).
 */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { Card } from '@/render/cards/Card';
import { size, useMotion, useScale, useStore } from '@/ui/theme';

import type { Flight, Timeline } from './timeline';

const MD = size.card.md;

function FlightCard({ flight }: { flight: Flight }) {
  const scale = useScale();
  const motion = useMotion();
  const progress = useSharedValue(0);
  // A flight's timing is fixed when it spawns.
  const [timing] = useState(() => {
    const now = performance.now();
    const delay = Math.max(0, flight.startMs - now);
    const duration = Math.max(16, flight.endMs - Math.max(flight.startMs, now));
    return { delay, duration };
  });
  const visibleAtStart = timing.delay === 0 || flight.visibleBeforeStart === true;

  useEffect(() => {
    const config = { ...motion.timing('base'), duration: timing.duration };
    progress.set(withDelay(timing.delay, withTiming(1, config)));
  }, [motion, progress, timing]);

  const { from, to, fromScale, toScale, fromRotate } = flight;
  const w = MD.width * scale;
  const h = MD.height * scale;
  const fades = motion.reduced && flight.fadeWhenReduced === true;

  const style = useAnimatedStyle(() => {
    const p = progress.get();
    if (fades) {
      return {
        opacity: p,
        transform: [
          { translateX: to.x * scale - w / 2 },
          { translateY: to.y * scale - h / 2 },
          { scale: toScale },
        ],
      };
    }
    const x = (from.x + (to.x - from.x) * p) * scale - w / 2;
    const y = (from.y + (to.y - from.y) * p) * scale - h / 2;
    return {
      opacity: visibleAtStart || p > 0 ? 1 : 0,
      transform: [
        { translateX: x },
        { translateY: y },
        { rotateZ: `${fromRotate * (1 - p)}deg` },
        { scale: fromScale + (toScale - fromScale) * p },
      ],
    };
  });

  return (
    <Card
      cardId={flight.cardId ?? 0}
      faceUp={flight.cardId !== null}
      size="md"
      state="rest"
      chosenColor={flight.chosenColor}
      style={[styles.abs, style]}
      testID={`flight-${flight.key}`}
    />
  );
}

export function Flights({ timeline }: { timeline: Timeline }) {
  const { flights } = useStore(timeline.store);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {flights.map((flight) => (
        <FlightCard key={flight.key} flight={flight} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute', left: 0, top: 0 },
});
