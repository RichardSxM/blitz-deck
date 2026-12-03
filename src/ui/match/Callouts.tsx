/**
 * Action callouts (spec 0004, AC-8): short words that float up and fade when a Block, a Flip, a
 * stack, a Prism's color call, a BLITZ!, a missed BLITZ! or a reshuffle happens. All text comes
 * from the `names` tokens. Each callout appears when its event starts animating (its offset in
 * the batch's presentation budget). Callouts spawn at move speed; their motion runs on the UI
 * thread. Under Reduce Motion they fade in place without rising.
 */
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import type { EventBatch, FilteredEvent } from '@/match/events';
import type { MatchRunner } from '@/match/runner';
import { CALLOUT, seatAnchor, TABLE, type Point } from '@/render/table/layout';
import { GameText } from '@/ui/GameText';
import { color, names, useMotion, useScale } from '@/ui/theme';

export type CalloutKind =
  'block' | 'flip' | 'stack' | 'color' | 'blitz' | 'missedBlitz' | 'reshuffle';

export interface Callout {
  kind: CalloutKind;
  text: string;
  tint: string;
  /** The seat it rises from (BLITZ! calls), or null for the center of the table. */
  seat: number | null;
  /** Ms after the batch starts, when its event begins to animate. */
  delayMs: number;
}

/** How long a callout stays on screen, in ms. */
export const CALLOUT_LIFE_MS = 900;
/** At most this many callouts show at once; older ones give way. */
const MAX_SHOWN = 3;

function calloutOf(event: FilteredEvent): Omit<Callout, 'delayMs'> | null {
  const c = names.callout;
  switch (event.type) {
    case 'turnSkipped':
      return { kind: 'block', text: c.block, tint: color.card.b.base, seat: null };
    case 'directionReversed':
      return { kind: 'flip', text: c.flip, tint: color.card.c.base, seat: null };
    case 'penaltyStacked':
      return {
        kind: 'stack',
        text: `${c.stackPrefix}${event.amount}`,
        tint: color.ui.warn,
        seat: null,
      };
    case 'colorChosen':
      return {
        kind: 'color',
        text: `${names.color[event.color]}${c.colorSuffix}`,
        tint: color.card[event.color].base,
        seat: null,
      };
    case 'blitzCalled':
      return { kind: 'blitz', text: c.blitz, tint: color.card.a.base, seat: event.seat };
    case 'blitzMissed':
      return { kind: 'missedBlitz', text: c.missedBlitz, tint: color.ui.danger, seat: event.seat };
    case 'pileReshuffled':
      return { kind: 'reshuffle', text: c.reshuffle, tint: color.ui.ink, seat: null };
    default:
      return null;
  }
}

/** The callouts one batch produces, each timed to the start of its event. */
export function calloutsFor(batch: Pick<EventBatch, 'events' | 'durations'>): Callout[] {
  const out: Callout[] = [];
  let offset = 0;
  batch.events.forEach((event, i) => {
    const callout = calloutOf(event);
    if (callout) out.push({ ...callout, delayMs: offset });
    offset += batch.durations[i] ?? 0;
  });
  return out;
}

/** Where a callout rises from, in design units, kept inside the table's width. */
export function calloutPoint(seat: number | null, seats: number): Point {
  if (seat === null) return { x: TABLE.width / 2, y: CALLOUT.y };
  if (seat === 0) return { x: TABLE.width / 2, y: 500 };
  const at = seatAnchor(seats, seat);
  const half = CALLOUT.width / 2 - 50;
  return { x: Math.min(TABLE.width - half, Math.max(half, at.x)), y: at.y + 100 };
}

interface Shown extends Callout {
  key: number;
  at: Point;
}

function CalloutText({ callout }: { callout: Shown }) {
  const scale = useScale();
  const motion = useMotion();
  const rise = useSharedValue(0);
  const opacity = useSharedValue(0);

  useEffect(() => {
    const appear = motion.timing('quick');
    const hold = CALLOUT_LIFE_MS - (appear.duration ?? 0) * 2;
    opacity.set(
      withSequence(withTiming(1, appear), withDelay(Math.max(0, hold), withTiming(0, appear))),
    );
    if (!motion.reduced) {
      rise.set(withTiming(1, { ...motion.timing('hero'), duration: CALLOUT_LIFE_MS }));
    }
  }, [motion, rise, opacity]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: -rise.get() * CALLOUT.rise * scale }],
  }));

  const w = CALLOUT.width * scale;
  return (
    <Animated.View
      pointerEvents="none"
      testID={`callout-${callout.kind}`}
      style={[
        styles.abs,
        { left: callout.at.x * scale - w / 2, top: (callout.at.y - 20) * scale, width: w },
        style,
      ]}
    >
      <GameText
        variant="title"
        align="center"
        numberOfLines={1}
        color={callout.tint}
        glow={{ color: callout.tint, radius: 10 }}
      >
        {callout.text}
      </GameText>
    </Animated.View>
  );
}

export function Callouts({ runner }: { runner: MatchRunner }) {
  const [shown, setShown] = useState<Shown[]>([]);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const generation = useRef(-1);
  const nextKey = useRef(0);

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
      for (const callout of calloutsFor(batch)) {
        later(callout.delayMs, () => {
          if (callout.kind === 'missedBlitz' && callout.seat === 0) {
            AccessibilityInfo.announceForAccessibility(callout.text);
          }
          const key = ++nextKey.current;
          const item: Shown = { ...callout, key, at: calloutPoint(callout.seat, seats) };
          setShown((list) => [...list, item].slice(-MAX_SHOWN));
          later(CALLOUT_LIFE_MS, () => setShown((list) => list.filter((c) => c.key !== key)));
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
    <>
      {shown.map((c) => (
        <CalloutText key={c.key} callout={c} />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
});
