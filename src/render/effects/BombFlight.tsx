/**
 * The bomb token's flight (spec 0011 AC-10): on `bombLit` it flies from the discard to the
 * receiver once the Bomb card has landed (at the event's offset), and on `bombPassed` from the old
 * holder's chip to the new one at once, beside play, in `bombFx.flightMs`. It lands where the
 * view names the holder (`bombSpot`), and the receiving chip keeps its own token hidden until then
 * (`bombFlight`), so one token is ever on screen.
 *
 * The flight is one progress value animated on the UI thread; React only spawns and removes it.
 * Under Reduce Motion there is no flight: the token simply shows on the new chip.
 */
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import type { MatchRunner } from '@/match/runner';
import { CARD_ICON_VIEWBOX, cardIcons } from '@/render/cards/icons';
import { bombFlight, bombMoments, bombSpot, LIGHT_FROM } from '@/render/table/bombSpot';
import type { Point } from '@/render/table/layout';
import { bombFx, color, useMotion, useScale } from '@/ui/theme';

interface Flying {
  key: number;
  from: Point;
  to: Point;
}

/** How high the flight arcs over the straight line, in design units. */
const ARC = 36;

function FlyingToken({ from, to }: { from: Point; to: Point }) {
  const scale = useScale();
  const motion = useMotion();
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withTiming(1, { ...motion.timing('base'), duration: bombFx.flightMs }));
  }, [p, motion]);
  const d = bombFx.tokenSize * scale;
  const style = useAnimatedStyle(() => {
    const t = p.get();
    const lift = Math.sin(t * Math.PI) * ARC;
    return {
      transform: [
        { translateX: (from.x + (to.x - from.x) * t) * scale - d / 2 },
        { translateY: (from.y + (to.y - from.y) * t - lift) * scale - d / 2 },
        { scale: 0.8 + 0.3 * Math.sin(t * Math.PI) + 0.2 * t },
      ],
    };
  });
  const inner = d * 0.7;
  return (
    <Animated.View
      testID="bomb-flight"
      pointerEvents="none"
      style={[
        styles.token,
        {
          width: d,
          height: d,
          borderRadius: d / 2,
          backgroundColor: color.ui.surface,
          boxShadow: `0px 0px ${12 * scale}px ${color.bomb.glow}`,
        },
        style,
      ]}
    >
      <Svg width={inner} height={inner} viewBox={`0 0 ${CARD_ICON_VIEWBOX} ${CARD_ICON_VIEWBOX}`}>
        <Path
          d={cardIcons.bomb}
          fill="none"
          stroke={color.bomb.core}
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Animated.View>
  );
}

export function BombFlight({ runner }: { runner: MatchRunner }) {
  const reduced = useMotion().reduced;
  const [flying, setFlying] = useState<Flying[]>([]);
  const live = useRef({ reduced });
  const generation = useRef(-1);
  const nextKey = useRef(0);

  useEffect(() => {
    live.current = { reduced };
  }, [reduced]);

  useEffect(() => {
    const pending = new Set<ReturnType<typeof setTimeout>>();
    const later = (ms: number, fn: () => void) => {
      const handle = setTimeout(() => {
        pending.delete(handle);
        fn();
      }, ms);
      pending.add(handle);
    };
    const clearAll = () => {
      for (const handle of pending) clearTimeout(handle);
      pending.clear();
      bombFlight.set(null);
    };
    const unsubscribe = runner.subscribe((batch) => {
      if (batch.generation !== generation.current) {
        generation.current = batch.generation;
        clearAll();
        setFlying([]);
      }
      if (live.current.reduced) return;
      const seats = batch.view.seats.length;
      for (const m of bombMoments(batch)) {
        if (m.kind === 'blast') {
          // The token goes with the burst: drop any flight still in the air.
          bombFlight.set(null);
          setFlying([]);
          continue;
        }
        const key = ++nextKey.current;
        // Hide the receiver's token from this publish until the flight lands.
        bombFlight.set({ seat: m.to, key });
        const start = m.kind === 'lit' ? m.delayMs : 0;
        const from = m.kind === 'lit' ? LIGHT_FROM : bombSpot(seats, m.from);
        later(start, () => {
          setFlying((list) => [...list, { key, from, to: bombSpot(seats, m.to) }]);
          later(bombFx.flightMs, () => {
            setFlying((list) => list.filter((f) => f.key !== key));
            if (bombFlight.get()?.key === key) bombFlight.set(null);
          });
        });
      }
    });
    return () => {
      unsubscribe();
      clearAll();
    };
  }, [runner]);

  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {flying.map((f) => (
        <FlyingToken key={f.key} from={f.from} to={f.to} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  token: { position: 'absolute', left: 0, top: 0, alignItems: 'center', justifyContent: 'center' },
});
