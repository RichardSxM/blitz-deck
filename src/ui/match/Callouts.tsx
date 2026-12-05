/**
 * Action callouts (spec 0004, AC-8): short words that float up and fade when a Block, a Flip, a
 * stack, a Prism's color call, a BLITZ!, a missed BLITZ! or a reshuffle happens (a power fire
 * has its own cut in banner, spec 0008 AC-14). All text comes
 * from the `names` tokens. Each callout appears when its event starts animating (its offset in
 * the batch's presentation budget). Callouts spawn at move speed; their motion runs on the UI
 * thread. Under Reduce Motion they fade in place without rising.
 *
 * Slam-In (spec 0009 AC-13, AC-14, AC-16): "SLAM!" pops at the slammer (above your hand when it
 * is you, with your reaction time under it), each seat a slam jumps over flashes "Skipped", your
 * dropped held move says "Slammed!", and a slam you were too slow for says "Too slow". Screen
 * readers hear the slam window you hold the twin for, and every slam outcome, politely.
 *
 * Shot Clock (spec 0010 AC-12): a timeout pops "Time's up!" (warn) at the seat, or "Kept" (calm)
 * for a drawn card kept at zero, above your hand when it is you. Screen readers hear one polite
 * line for it ("Time's up, you drew 1", "Kept", "Volt ran out of time"); nothing else announces
 * that batch's draw or stack, so nothing is said twice. A rival's "Kept" is shown, not spoken.
 *
 * Hot Potato Bomb (spec 0011 AC-13, AC-14): a light pops "Bomb lit!" at the receiver, or "Bomb on
 * you!" above your hand when it is you, and a pass that lands on you pops "Bomb on you!" (a pass
 * between rivals shows nothing: the token moving is the cue). A blast pops "BOOM! +n" at the
 * holder. Screen readers hear one polite line for each light, each pass to or from you, and
 * each blast; a pass between two rivals is not announced.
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
import { activeLeft } from '@/render/activeClock';
import { CALLOUT, PILES, seatAnchor, TABLE, type Point } from '@/render/table/layout';
import { matchStore, type SlamCue } from '@/stores/matchStore';
import { GameText } from '@/ui/GameText';
import { animateTo, color, names, size, slamWords, space, useMotion, useScale } from '@/ui/theme';

import { secondsWords } from './BombToken';
import { chainTier, comboScale, comboText, comboTint, lastCardLeadMs } from './chainFx';

export type CalloutKind =
  | 'block'
  | 'flip'
  | 'stack'
  | 'color'
  | 'blitz'
  | 'missedBlitz'
  | 'reshuffle'
  | 'combo'
  | 'slam'
  | 'skipped'
  | 'slammed'
  | 'tooSlow'
  | 'timeUp'
  | 'kept'
  | 'bombLit'
  | 'bombOnYou'
  | 'boom';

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
  /** A small line under the text: your reaction time under your "SLAM!" (spec 0009 AC-13). */
  sub?: string;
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
    case 'pileReshuffled':
      return { kind: 'reshuffle', text: c.reshuffle, tint: color.ui.ink, seat: null };
    case 'slamWon':
      return { kind: 'slam', text: slamWords.slam, tint: color.ui.ink, seat: event.seat };
    case 'heldMoveRejected':
      return event.seat === 0
        ? { kind: 'slammed', text: slamWords.slammed, tint: color.ui.danger, seat: 0 }
        : null;
    case 'timeout':
      return event.stage === 'choose'
        ? { kind: 'timeUp', text: names.clock.timeUp, tint: color.ui.warn, seat: event.seat }
        : { kind: 'kept', text: names.clock.kept, tint: color.ui.ink, seat: event.seat };
    case 'bombLit':
      return event.holder === 0
        ? { kind: 'bombLit', text: names.bomb.onYou, tint: color.ui.danger, seat: 0 }
        : { kind: 'bombLit', text: names.bomb.lit, tint: color.ui.danger, seat: event.holder };
    case 'bombPassed':
      return event.to === 0
        ? { kind: 'bombOnYou', text: names.bomb.onYou, tint: color.ui.danger, seat: 0 }
        : null;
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
  // A winning slam's seats in between lose their turn before its `slamWon` (spec 0009 AC-13):
  // those skips flash "Skipped" at the seat, not a Block.
  const slamAt = batch.events.findIndex((e) => e.type === 'slamWon');
  batch.events.forEach((event, i) => {
    const duration = batch.durations[i] ?? 0;
    if (event.type === 'turnSkipped' && i < slamAt && event.reason === undefined) {
      out.push({
        kind: 'skipped',
        text: slamWords.skipped,
        tint: color.ui.warn,
        seat: event.seat,
        delayMs: offset,
        scale: 1,
      });
    } else if (event.type === 'cardsPlayed') {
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
    } else if (event.type === 'bombExploded') {
      out.push({
        kind: 'boom',
        text: names.bomb.boom.replace('{n}', String(blastDraws(batch.events, event.holder))),
        tint: color.ui.danger,
        seat: event.holder,
        delayMs: offset,
        scale: 1,
      });
    } else {
      const callout = calloutOf(event);
      if (callout) out.push({ ...callout, delayMs: offset, scale: 1 });
    }
    offset += duration;
  });
  return out;
}

/** The cards a blast drew for its holder: the batch's `cardDrawn` with reason `bomb` (AC-14). */
export function blastDraws(events: readonly FilteredEvent[], holder: number): number {
  return events.filter((e) => e.type === 'cardDrawn' && e.reason === 'bomb' && e.seat === holder)
    .length;
}

/**
 * The polite lines a screen reader hears for a batch's bomb events (spec 0011 AC-13, AC-14), at
 * each event's offset. `passLeftMs` is the fuse left when the batch publishes, for a pass to you.
 * A pass between two rivals says nothing.
 */
export function bombLines(
  batch: Pick<EventBatch, 'events' | 'durations'>,
  seatNames: readonly string[],
  passLeftMs: number,
): { delayMs: number; text: string }[] {
  const w = names.bomb;
  const name = (seat: number) => seatNames[seat] ?? `Seat ${seat}`;
  const out: { delayMs: number; text: string }[] = [];
  let offset = 0;
  batch.events.forEach((event, i) => {
    let text: string | null = null;
    if (event.type === 'bombLit') {
      text =
        event.holder === 0
          ? w.litOnYou.replace('{time}', secondsWords(Math.round(event.fuseMs / 1000)))
          : w.litOn.replace('{name}', name(event.holder));
    } else if (event.type === 'bombPassed') {
      if (event.to === 0) {
        const s = Math.max(1, Math.ceil(passLeftMs / 1000));
        text = w.passedToYou.replace('{time}', secondsWords(s));
      } else if (event.from === 0) text = w.passedTo.replace('{name}', name(event.to));
    } else if (event.type === 'bombExploded') {
      const n = String(blastDraws(batch.events, event.holder));
      text =
        event.holder === 0
          ? w.youBlew.replace('{n}', n)
          : w.rivalBlew.replace('{name}', name(event.holder)).replace('{n}', n);
    }
    if (text !== null) out.push({ delayMs: offset, text });
    offset += batch.durations[i] ?? 0;
  });
  return out;
}

/** The bomb's fuse left as a batch publishes, in active time (AC-13), or the full fuse if unlit. */
function fuseLeftNow(view: EventBatch['view'], startAt: number): number {
  const bomb = view.bomb;
  if (!bomb) return 0;
  if (bomb.explodesAt === null) return bomb.fuseMs;
  const clock = matchStore.getState().clock;
  if (!clock) return bomb.explodesAt - startAt;
  // `activeLeft` takes a UI thread time: JS time less the calibrated offset.
  return activeLeft(clock, performance.now() - clock.offsetMs, bomb.explodesAt);
}

/**
 * The one line a screen reader hears for a timeout batch (spec 0010 AC-12), or null. The amount
 * comes from the batch's `cardDrawn` and `penaltyTaken` events; `seatNames` is indexed by seat.
 */
export function timeoutLine(
  events: readonly FilteredEvent[],
  seatNames: readonly string[],
): string | null {
  const timeout = events.find((e) => e.type === 'timeout');
  if (!timeout) return null;
  const seat = timeout.seat;
  if (seat !== 0) {
    if (timeout.stage !== 'choose') return null;
    return names.clock.rivalOut.replace('{name}', seatNames[seat] ?? `Seat ${seat}`);
  }
  if (timeout.stage !== 'choose') return names.clock.kept;
  const taken = events.find((e) => e.type === 'penaltyTaken' && e.seat === 0);
  if (taken?.type === 'penaltyTaken') {
    return names.clock.youTook.replace('{n}', String(taken.drawn));
  }
  const drawn = events.filter(
    (e) => e.type === 'cardDrawn' && e.seat === 0 && e.reason === 'timeout',
  ).length;
  // A shield bounced the stack: nothing drawn, nothing taken.
  if (drawn === 0) return names.clock.timeUp;
  return names.clock.youDrew.replace('{n}', String(drawn));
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
  const pops = combo || callout.kind === 'slam' || callout.kind === 'boom';
  const rise = useSharedValue(0);
  const opacity = useSharedValue(0);
  const pop = useSharedValue(pops && !motion.reduced ? COMBO_POP_FROM : 1);

  useEffect(() => {
    const appear = motion.timing('quick');
    const hold = CALLOUT_LIFE_MS - (appear.duration ?? 0) * 2;
    opacity.set(
      withSequence(withTiming(1, appear), withDelay(Math.max(0, hold), withTiming(0, appear))),
    );
    // Reduce Motion: every tier is a short fade in place (spec 0007, AC-14).
    if (!motion.reduced) {
      rise.set(withTiming(1, { ...motion.timing('hero'), duration: CALLOUT_LIFE_MS }));
      if (pops) pop.set(animateTo(1, motion.spring('bouncy')));
    }
  }, [motion, pops, rise, opacity, pop]);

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
      {callout.sub !== undefined && (
        <GameText variant="label" align="center" color={callout.tint}>
          {callout.sub}
        </GameText>
      )}
    </Animated.View>
  );
}

/** Chains are announced politely (queued, low priority), with the rival's name when not yours. */
function announceCombo(callout: Callout): void {
  const who = callout.seat === 0 ? null : matchStore.getState().seatMeta[callout.seat ?? -1]?.name;
  const text = who ? `${who}, ${callout.text}` : callout.text;
  AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true, priority: 'low' });
}

/** Slam lines are polite: queued behind whatever is being read (spec 0009 AC-13, AC-16). */
function announcePolitely(text: string): void {
  AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true, priority: 'low' });
}

/** "SLAM!" for you carries your time (spec 0009 AC-13, AC-17); it is read either way. */
function slamDetails(callout: Callout): Callout {
  if (callout.kind !== 'slam') return callout;
  if (callout.seat === 0) {
    const ms = matchStore.getState().slam?.reactMs;
    if (ms == null) return callout;
    announcePolitely(slamWords.youSlammed.replace('{ms}', String(ms)));
    return { ...callout, sub: slamWords.reactMs.replace('{ms}', String(ms)) };
  }
  const name = matchStore.getState().seatMeta[callout.seat ?? -1]?.name;
  if (name) announcePolitely(slamWords.rivalSlammed.replace('{name}', name));
  return callout;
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
    const show = (callout: Callout, seats: number) => {
      const key = ++nextKey.current;
      const item: Shown = { ...callout, key, at: calloutOrigin(callout, seats) };
      setShown((list) => [...list, item].slice(-MAX_SHOWN));
      later(CALLOUT_LIFE_MS, () => setShown((list) => list.filter((c) => c.key !== key)));
    };

    // Spec 0009 AC-14, AC-16: "Too slow" and the window line come from your slam cue.
    const unwatch = matchStore.subscribe((state, prev) => {
      const cue: SlamCue | null = state.slam;
      const was = prev.slam;
      if (!cue) return;
      const fresh = was?.opensAt !== cue.opensAt;
      if (fresh && cue.open && cue.twin !== null) announcePolitely(slamWords.holdTwin);
      if (cue.mine === 'late' && (fresh || was?.mine !== 'late')) {
        announcePolitely(slamWords.tooSlow);
        const seats = state.view?.seats.length ?? 4;
        show(
          {
            kind: 'tooSlow',
            text: slamWords.tooSlow,
            tint: color.ui.danger,
            seat: 0,
            delayMs: 0,
            scale: 1,
          },
          seats,
        );
      }
    });

    const unsubscribe = runner.subscribe((batch) => {
      if (batch.generation !== generation.current) {
        generation.current = batch.generation;
        for (const handle of pending) clearTimeout(handle);
        pending.clear();
        setShown([]);
      }
      const seats = batch.view.seats.length;
      const seatNames = matchStore.getState().seatMeta.map((m) => m.name);
      const clockLine = timeoutLine(batch.events, seatNames);
      // Spec 0011 AC-13, AC-14: read the fuse now, as the batch publishes.
      const passLeft = fuseLeftNow(batch.view, batch.startAt);
      for (const line of bombLines(batch, seatNames, passLeft)) {
        later(line.delayMs, () => announcePolitely(line.text));
      }
      for (const callout of calloutsFor(batch)) {
        later(callout.delayMs, () => {
          if ((callout.kind === 'timeUp' || callout.kind === 'kept') && clockLine) {
            announcePolitely(clockLine);
          }
          if (callout.kind === 'missedBlitz' && callout.seat === 0) {
            AccessibilityInfo.announceForAccessibility(callout.text);
          }
          if (callout.kind === 'combo') announceCombo(callout);
          if (callout.kind === 'slammed') announcePolitely(callout.text);
          show(slamDetails(callout), seats);
        });
      }
    });

    return () => {
      unsubscribe();
      unwatch();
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
