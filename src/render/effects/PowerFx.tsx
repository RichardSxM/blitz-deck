/**
 * Power landing effects (spec 0008, AC-14): what a fire does where it lands, after the cut in
 * banner (`powerFx.cutInMs`), in `powerFx.effectMs`, plus the bounce in `powerFx.bounceMs`.
 *
 * - Steal: meter cells stream from the target's chip to the firer's meter (yours, or a rival's
 *   chip pips).
 * - Wildfire: the burned cards fly from the hand in flames and tuck under the discard.
 * - A bounce: the stack badge slides from the shielded seat to the seat it now aims at.
 * - Freeze and Shield land as their status overlays (`IceCrust`, `HexRing`), which form on
 *   their own after the cut in.
 *
 * Moments come from each published batch at their event's offset (like the callouts). Every
 * frame runs on the UI thread; React only spawns and removes. Under Reduce Motion each effect is
 * a short fade at its landing point. Streamed cells follow the particle budget.
 */
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import type { CardId, CharacterId, PowerId, Seat } from '@/engine';
import type { EventBatch } from '@/match/events';
import type { MatchRunner } from '@/match/runner';
import { Card } from '@/render/cards/Card';
import { chipCenter, PILES, seatAnchor, YOUR_METER, type Point } from '@/render/table/layout';
import { GameText } from '@/ui/GameText';
import { characters, color, names, powerFx, radius, space, useMotion, useScale } from '@/ui/theme';

import { useEffects } from './effects';

export type PowerMoment =
  | {
      kind: 'fired';
      delayMs: number;
      seat: Seat;
      characterId: CharacterId;
      powerId: PowerId;
      target: Seat | null;
      cards: CardId[];
    }
  | { kind: 'bounce'; delayMs: number; from: Seat; to: Seat; amount: number };

/** The power moments in one batch, in event order, each at its event's offset. */
export function powerMoments(batch: Pick<EventBatch, 'events' | 'durations'>): PowerMoment[] {
  const out: PowerMoment[] = [];
  let offset = 0;
  batch.events.forEach((event, i) => {
    if (event.type === 'powerFired') {
      out.push({
        kind: 'fired',
        delayMs: offset,
        seat: event.seat,
        characterId: event.characterId,
        powerId: event.powerId,
        target: event.target ?? null,
        cards: event.cards ?? [],
      });
    } else if (event.type === 'penaltyBounced') {
      out.push({
        kind: 'bounce',
        delayMs: offset,
        from: event.from,
        to: event.to,
        amount: event.amount,
      });
    }
    offset += batch.durations[i] ?? 0;
  });
  return out;
}

/** Where streamed cells land for a firer: your meter, or a rival's chip. */
function meterPoint(seats: number, seat: Seat): Point {
  return seat === 0 ? YOUR_METER : chipCenter(seats, seat);
}

/** Where a seat's burned cards leave from: your hand, or a rival's fan. */
function handPoint(seats: number, seat: Seat): Point {
  return seatAnchor(seats, seat);
}

/** One point moving from `from` to `to` over `ms` after `delay`, fading at both ends. */
function useTravel(delay: number, ms: number) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withDelay(delay, withTiming(1, { duration: ms })));
  }, [p, delay, ms]);
  return p;
}

function Cell({ from, to, delay, tint }: { from: Point; to: Point; delay: number; tint: string }) {
  const scale = useScale();
  const reduced = useMotion().reduced;
  const travel = Math.round(powerFx.effectMs * 0.6);
  const p = useTravel(delay, travel);
  const style = useAnimatedStyle(() => {
    const t = p.get();
    const at = reduced ? 1 : t;
    // A small arc upward, so the stream reads as flowing rather than sliding.
    const lift = reduced ? 0 : Math.sin(t * Math.PI) * 30;
    return {
      opacity: t <= 0 ? 0 : t < 0.85 ? 1 : (1 - t) / 0.15,
      transform: [
        { translateX: (from.x + (to.x - from.x) * at) * scale },
        { translateY: (from.y + (to.y - from.y) * at - lift) * scale },
      ],
    };
  });
  const s = 10 * scale;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.dot,
        {
          width: s,
          height: s,
          marginLeft: -s / 2,
          marginTop: -s / 2,
          borderRadius: s / 2,
          backgroundColor: tint,
          boxShadow: `0px 0px ${8 * scale}px ${tint}`,
        },
        style,
      ]}
    />
  );
}

/** Steal: cells stream from the target's chip to the firer's meter. */
function StealStream({ from, to, cells }: { from: Point; to: Point; cells: number }) {
  const tint = characters.glitch.color;
  const gap = cells > 1 ? Math.round((powerFx.effectMs * 0.4) / (cells - 1)) : 0;
  return (
    <>
      {Array.from({ length: cells }, (_, i) => (
        <Cell key={i} from={from} to={to} delay={i * gap} tint={tint} />
      ))}
    </>
  );
}

/** Wildfire: one burned card flying from the hand in flames, tucking under the discard. */
function BurnCard({ card, from, index }: { card: CardId; from: Point; index: number }) {
  const scale = useScale();
  const reduced = useMotion().reduced;
  const flame = characters.ember.color;
  const p = useTravel(index * 60, powerFx.effectMs - 60);
  const to = PILES.discard;
  const style = useAnimatedStyle(() => {
    const t = p.get();
    const at = reduced ? 1 : t;
    return {
      opacity: t <= 0 ? 0 : t < 0.7 ? 1 : (1 - t) / 0.3,
      transform: [
        { translateX: (from.x + (to.x - from.x) * at) * scale },
        { translateY: (from.y + (to.y - from.y) * at) * scale },
        { scale: reduced ? 0.8 : 1 - 0.3 * t },
        { rotate: `${reduced ? 0 : (index % 2 ? 1 : -1) * 14 * (1 - t)}deg` },
      ],
    };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.card, style]}>
      <View style={styles.center}>
        <Card cardId={card} faceUp size="sm" state="rest" testID={`burn-${card}`} />
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: radius.card.sm * scale,
              backgroundColor: flame,
              opacity: 0.45,
              boxShadow: `0px 0px ${16 * scale}px ${flame}`,
            },
          ]}
        />
      </View>
    </Animated.View>
  );
}

/** The bounce: the stack badge slides from the shielded seat to its new target. */
function BounceBadge({ from, to, amount }: { from: Point; to: Point; amount: number }) {
  const scale = useScale();
  const reduced = useMotion().reduced;
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(
      withSequence(
        withTiming(0.15, { duration: powerFx.bounceMs * 0.2 }),
        withTiming(1, { duration: powerFx.bounceMs * 0.8 }),
      ),
    );
  }, [p]);
  const style = useAnimatedStyle(() => {
    const t = p.get();
    const at = reduced ? 1 : t;
    return {
      opacity: t < 0.9 ? 1 : (1 - t) / 0.1,
      transform: [
        { translateX: (from.x + (to.x - from.x) * at) * scale },
        { translateY: (from.y + (to.y - from.y) * at) * scale },
      ],
    };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.badge, style]}>
      <View
        style={{
          paddingHorizontal: space[2] * scale,
          borderRadius: radius.chip,
          backgroundColor: color.ui.surface,
          borderWidth: 2 * scale,
          borderColor: color.ui.warn,
          boxShadow: `0px 0px ${10 * scale}px ${color.ui.warn}`,
        }}
      >
        <GameText variant="label" family="ui" tabular fixed color={color.ui.warn}>
          {`${names.callout.stackPrefix}${amount}`}
        </GameText>
      </View>
    </Animated.View>
  );
}

interface Spawned {
  key: number;
  moment: PowerMoment;
  seats: number;
}

function Effect({ item, cells }: { item: Spawned; cells: number }) {
  const { moment: m, seats } = item;
  if (m.kind === 'bounce') {
    return (
      <BounceBadge
        from={chipCenter(seats, m.from)}
        to={chipCenter(seats, m.to)}
        amount={m.amount}
      />
    );
  }
  if (m.powerId === 'steal' && m.target !== null) {
    return (
      <StealStream
        from={chipCenter(seats, m.target)}
        to={meterPoint(seats, m.seat)}
        cells={cells}
      />
    );
  }
  if (m.powerId === 'wildfire') {
    const from = handPoint(seats, m.seat);
    return (
      <>
        {m.cards.map((card, i) => (
          <BurnCard key={card} card={card} from={from} index={i} />
        ))}
      </>
    );
  }
  return null;
}

/** How long an effect stays mounted once it starts. */
function lifeOf(m: PowerMoment): number {
  return m.kind === 'bounce' ? powerFx.bounceMs : powerFx.effectMs;
}

/** When an effect starts after its batch: a bounce at once, a fire's after the cut in. */
function startOf(m: PowerMoment): number {
  return m.kind === 'bounce' ? m.delayMs : m.delayMs + powerFx.cutInMs;
}

/** Whether a moment draws anything here (Freeze and Shield land as overlays). */
function drawsHere(m: PowerMoment): boolean {
  return m.kind === 'bounce' || m.powerId === 'steal' || m.powerId === 'wildfire';
}

export function PowerFx({ runner }: { runner: MatchRunner }) {
  const [shown, setShown] = useState<Spawned[]>([]);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const generation = useRef(-1);
  const nextKey = useRef(0);
  const { particleBudget } = useEffects();
  // At least one cell always streams, so Steal still reads with no particle budget left.
  const cells = particleBudget > 0 ? powerFx.cells : 1;

  useEffect(() => {
    const pending = timers.current;
    const later = (ms: number, fn: () => void) => {
      const handle = setTimeout(() => {
        pending.delete(handle);
        fn();
      }, ms);
      pending.add(handle);
    };
    const unsubscribe = runner.subscribe((batch) => {
      if (batch.generation !== generation.current) {
        generation.current = batch.generation;
        for (const handle of pending) clearTimeout(handle);
        pending.clear();
        setShown([]);
      }
      const seats = batch.view.seats.length;
      for (const moment of powerMoments(batch)) {
        if (!drawsHere(moment)) continue;
        later(startOf(moment), () => {
          const key = ++nextKey.current;
          setShown((list) => [...list, { key, moment, seats }]);
          later(lifeOf(moment), () => setShown((list) => list.filter((e) => e.key !== key)));
        });
      }
    });
    return () => {
      unsubscribe();
      for (const handle of pending) clearTimeout(handle);
      pending.clear();
    };
  }, [runner]);

  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      testID="power-fx"
      // Effects are decoration: the fire line and the chip labels carry the meaning.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {shown.map((item) => (
        <View
          key={item.key}
          testID={`power-fx-${item.moment.kind}`}
          style={StyleSheet.absoluteFill}
        >
          <Effect item={item} cells={cells} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  dot: { position: 'absolute', left: 0, top: 0 },
  card: { position: 'absolute', left: 0, top: 0 },
  center: { transform: [{ translateX: '-50%' }, { translateY: '-50%' }] },
  badge: { position: 'absolute', left: 0, top: 0 },
});
