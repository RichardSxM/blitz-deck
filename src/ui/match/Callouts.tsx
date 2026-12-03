/**
 * Action callouts (spec 0004, AC-8): short words that float up and fade when a Block, a Flip, a
 * stack, a Prism's color call, a BLITZ!, a missed BLITZ!, a reshuffle or a power fire
 * (spec 0008, plain until the cut in banner) happens. All text comes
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
import { CALLOUT, PILES, seatAnchor, TABLE, type Point } from '@/render/table/layout';
import { matchStore } from '@/stores/matchStore';
import { GameText } from '@/ui/GameText';
import {
  animateTo,
  characters,
  color,
  names,
  powerWords,
  size,
  space,
  useMotion,
  useScale,
} from '@/ui/theme';

import { chainTier, comboScale, comboText, comboTint, lastCardLeadMs } from './chainFx';

export type CalloutKind =
  'block' | 'flip' | 'stack' | 'color' | 'blitz' | 'missedBlitz' | 'reshuffle' | 'combo' | 'power';

export interface Callout {
  kind: CalloutKind;
  text: string;
  tint: string;
  /**
   * The seat it rises from (BLITZ! calls, chains), or null for the center of the table. Your
   * chain callouts rise from the discard instead (spec 0007, AC-14).
   */
  seat: number | null;
  /** Ms after the batch starts, when its event begins to animate. */
  delayMs: number;
  /** Size against a plain callout: the chain tier's scale, 1 for everything else. */
  scale: number;
}

/** How long a callout stays on screen, in ms. */
export const CALLOUT_LIFE_MS = 900;
/** At most this many callouts show at once; older ones give way. */
const MAX_SHOWN = 3;

function calloutOf(event: FilteredEvent): Omit<Callout, 'delayMs' | 'scale'> | null {
  const c = names.callout;
  switch (event.type) {
    case 'turnSkipped':
      // A freeze skip is the ice shattering (spec 0008 AC-14), never a Block.
      if (event.reason === 'freeze') return null;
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
    case 'powerFired': {
      // Spec 0008 AC-14, plain for now: the power's name rises from the firer, in its color.
      const look = characters[event.characterId];
      return {
        kind: 'power',
        text: powerWords.fired.replace('{power}', look.powerName.toUpperCase()),
        tint: look.color,
        seat: event.seat,
      };
    }
    case 'pileReshuffled':
      return { kind: 'reshuffle', text: c.reshuffle, tint: color.ui.ink, seat: null };
    default:
      return null;
  }
}

/**
 * The callouts one batch produces, in event order. Each starts with its event, except a chain
 * (2 or more cards), which lands as its last card leaves the hand (spec 0007, AC-14).
 */
export function calloutsFor(batch: Pick<EventBatch, 'events' | 'durations'>): Callout[] {
  const out: Callout[] = [];
  let offset = 0;
  batch.events.forEach((event, i) => {
    const duration = batch.durations[i] ?? 0;
    if (event.type === 'cardsPlayed') {
      const n = event.cards.length;
      const tier = chainTier(n);
      if (tier !== null) {
        out.push({
          kind: 'combo',
          text: comboText(n),
          tint: comboTint(tier),
          seat: event.seat,
          delayMs: offset + lastCardLeadMs(n, duration),
          scale: comboScale(tier, event.seat),
        });
      }
    } else {
      const callout = calloutOf(event);
      if (callout) out.push({ ...callout, delayMs: offset, scale: 1 });
    }
    offset += duration;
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

/** The widest a chain callout ever looks, in design units: the table less a margin each side. */
const COMBO_SPAN = TABLE.width - 2 * space[4];

/** How wide a chain callout's box is drawn, so at its scale it never passes the table's edge. */
export function comboBoxWidth(scale: number): number {
  return Math.min(CALLOUT.width, COMBO_SPAN / scale);
}

/**
 * A callout's anchor. Your chains rise from the discard (pulled in so the scaled text stays on
 * the table); everything else uses `calloutPoint`.
 */
export function calloutOrigin(
  callout: Pick<Callout, 'kind' | 'seat' | 'scale'>,
  seats: number,
): Point {
  if (callout.kind === 'combo' && callout.seat === 0) {
    const half = (comboBoxWidth(callout.scale) * callout.scale) / 2;
    const x = Math.min(TABLE.width - half, Math.max(half, PILES.discard.x));
    return { x, y: PILES.discard.y - size.card.md.height / 2 };
  }
  return calloutPoint(callout.seat, seats);
}

interface Shown extends Callout {
  key: number;
  at: Point;
}

/** A chain callout pops in from this share of its size (not under Reduce Motion). */
const COMBO_POP_FROM = 0.7;

function CalloutText({ callout }: { callout: Shown }) {
  const scale = useScale();
  const motion = useMotion();
  const combo = callout.kind === 'combo';
  const rise = useSharedValue(0);
  const opacity = useSharedValue(0);
  const pop = useSharedValue(combo && !motion.reduced ? COMBO_POP_FROM : 1);

  useEffect(() => {
    const appear = motion.timing('quick');
    const hold = CALLOUT_LIFE_MS - (appear.duration ?? 0) * 2;
    opacity.set(
      withSequence(withTiming(1, appear), withDelay(Math.max(0, hold), withTiming(0, appear))),
    );
    // Reduce Motion: every tier is a short fade in place (spec 0007, AC-14).
    if (!motion.reduced) {
      rise.set(withTiming(1, { ...motion.timing('hero'), duration: CALLOUT_LIFE_MS }));
      if (combo) pop.set(animateTo(1, motion.spring('bouncy')));
    }
  }, [motion, combo, rise, opacity, pop]);

  const tierScale = callout.scale;
  const style = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [
      { translateY: -rise.get() * CALLOUT.rise * scale },
      { scale: pop.get() * tierScale },
    ],
  }));

  const w = (combo ? comboBoxWidth(tierScale) : CALLOUT.width) * scale;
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
        adjustsFontSizeToFit={combo}
        minimumFontScale={0.7}
        color={callout.tint}
        glow={{ color: callout.tint, radius: 10 }}
      >
        {callout.text}
      </GameText>
    </Animated.View>
  );
}

/** Chains are announced politely (queued, low priority), with the rival's name when not yours. */
function announceCombo(callout: Callout): void {
  const who = callout.seat === 0 ? null : matchStore.getState().seatMeta[callout.seat ?? -1]?.name;
  const text = who ? `${who}, ${callout.text}` : callout.text;
  AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true, priority: 'low' });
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
          if (callout.kind === 'combo') announceCombo(callout);
          const key = ++nextKey.current;
          const item: Shown = { ...callout, key, at: calloutOrigin(callout, seats) };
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
