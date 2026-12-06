/**
 * Your hand (spec 0004, AC-3 to AC-6): auto sorted, one fanned row or staggered rows, every card
 * playable by a tap or an upward flick. Each card slides to its slot on the UI thread; a card
 * drawn from the pile makes the flight itself when it mounts, and while it waits on Keep it sits
 * raised. A tap is stamped with `performance.now()` on the UI thread at touch down and sent only
 * when the touch ends as a tap (spec 0009 AC-5); a flick goes the slide path, JS stamped, so it
 * never slams.
 *
 * Slam-In (spec 0009 AC-12, AC-15, AC-16): while a window you hold the twin for is open, the
 * twin lifts and pulses in its own color, its label adds "twin" and it offers "Slam". Your move
 * held for a window waits lifted and dimmed above its slot until the window closes.
 *
 * In Blitz, one pan over the whole hand builds chains (spec 0007, AC-6 to AC-8): press a playable
 * card and move sideways `hand.slideStart`, then pass over cards to collect them, back up to drop
 * the last, lift to play, or move `hand.cancelDrop` below the front row to cancel. Hit testing
 * and collection run on the UI thread from the store's `ChainMap`; only the collected states
 * (discrete changes) and the finished play cross to JS.
 *
 * Starters show the chain hint edge on your `choose` turn (AC-15). Screen reader users build the
 * same chain with accessibility actions (AC-16): "Start chain" on a starter, "Add to chain" on
 * each card that extends it, "Play chain" and "Cancel chain" on collected cards. That chain is
 * the hand's own collected state, so it walks the same map and clears on the same events.
 *
 * Aim mode (spec 0008 AC-12, AC-13, AC-17) owns the hand while it lasts: no slide or flick can
 * start. For Wildfire, cards in `powerCards` glow and a tap (or "Burn" / "Unburn") toggles one, up
 * to the limit; then unselected cards dim. A slide in progress blocks the meter (`sliding`).
 *
 * Drag hold (spec 0011 AC-7): while a slide or a flick is active, cards that only arrive (a bomb
 * blast on you) are not laid out yet. The hand keeps its rows, card size and positions, and the
 * slide goes on; on the finger lifting the new cards join at their sorted places and the hand
 * reflows. A card leaving the hand still ends the hold at once.
 */
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  AccessibilityInfo,
  StyleSheet,
  View,
  type AccessibilityActionEvent,
  type AccessibilityActionInfo,
} from 'react-native';
import {
  GestureDetector,
  useCompetingGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { cardOf, type CardId } from '@/engine';
import { nextFromMap, type ChainMap } from '@/match/chainMap';
import type { MatchRunner } from '@/match/runner';
import { Card } from '@/render/cards/Card';
import { aimStore, burnLimit, useAimStore } from '@/stores/aimStore';
import { useMatchStore } from '@/stores/matchStore';
import {
  animateTo,
  color,
  hand as handTokens,
  radius,
  size,
  slamFx,
  slamWords,
  useMotion,
  useScale,
  useStore,
  type CardStateName,
} from '@/ui/theme';

import { chainStates, slideStep } from './chainSlide';
import {
  cardAt,
  chainCancelY,
  DRAWN_RAISE,
  handSlots,
  sortHand,
  type Point,
  type Slot,
} from './layout';
import type { Timeline } from './timeline';
import { useSpotlightTarget } from '@/ui/tutorial/spotlightTargets';

const MD = size.card.md;
const SHAKE = 6;

/**
 * Upward flick (AC-5), in points: the pan starts once the finger moves up `start`, and plays
 * on release past `distance` or faster than `velocity` upward. Sideways drags fail, so they
 * never steal a tap on a neighbor.
 */
const FLICK = { start: 12, distance: 48, velocity: 650, sideways: 28 } as const;
/** A tap fails past this travel (under `hand.slideStart`), so a tap is never also a slide. */
const TAP_SLOP = 10;

interface HandCardProps {
  cardId: CardId;
  slot: Slot;
  order: number;
  state: CardStateName;
  shakeToken: number;
  timeline: Timeline;
  /** A finished tap, with its UI thread touch down stamp (spec 0009 AC-5). */
  onTap: (cardId: CardId, stampMs: number) => void;
  /** An upward flick's release; ignored while aiming. */
  onFlick: (cardId: CardId) => void;
  /** A flick became active, and its touch ended (spec 0011 AC-7, the drag hold). */
  onDragStart: () => void;
  onDragEnd: () => void;
  /**
   * Bumped whenever whose turn it is changes: a flick that began under another value snaps back
   * and sends nothing (spec 0010 AC-6, your turn ended mid flick).
   */
  turnSV: SharedValue<number>;
  /** True once the current touch became a chain slide, so its release is never also a tap. */
  slidRef: RefObject<boolean>;
  /** Spec 0009: your open window's twin, or your move held for a window. */
  slam: 'twin' | 'held' | null;
  /** The twin can still be slammed (not yet claimed): it offers the "Slam" action. */
  slammable: boolean;
  /** Chain starter hint edge (AC-15). */
  hint: boolean;
  /** Chain actions for screen readers (AC-16); undefined when the card has none. */
  chainActions: readonly AccessibilityActionInfo[] | undefined;
  onChainAction: (cardId: CardId, action: string) => void;
}

function HandCard({
  cardId,
  slot,
  order,
  state,
  shakeToken,
  timeline,
  onTap,
  onFlick,
  onDragStart,
  onDragEnd,
  turnSV,
  slidRef,
  slam,
  slammable,
  hint,
  chainActions,
  onChainAction,
}: HandCardProps) {
  const scale = useScale();
  const motion = useMotion();
  const { setNode: spotRef, onLayout: spotLayout } = useSpotlightTarget(`hand-card:${cardId}`);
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
  /** `turnSV` when this flick began. */
  const flickTurn = useSharedValue(0);
  const arrived = useRef(arrival === undefined);

  const settleBack = motion.spring('snappy');
  const pan = usePanGesture({
    activeOffsetY: -FLICK.start,
    failOffsetX: [-FLICK.sideways, FLICK.sideways],
    onBegin: () => {
      'worklet';
      dragged.set(0);
      flickTurn.set(turnSV.get());
    },
    onActivate: () => {
      'worklet';
      dragged.set(1);
      scheduleOnRN(onDragStart);
    },
    onUpdate: (e) => {
      'worklet';
      lift.set(Math.min(0, e.translationY));
    },
    onDeactivate: (e) => {
      'worklet';
      const sameTurn = flickTurn.get() === turnSV.get();
      if (sameTurn && (e.translationY <= -FLICK.distance || e.velocityY <= -FLICK.velocity)) {
        scheduleOnRN(onFlick, cardId);
      }
      lift.set(animateTo(0, settleBack));
    },
    onFinalize: () => {
      'worklet';
      // Only a flick that became active took the hold.
      if (dragged.get() === 1) scheduleOnRN(onDragEnd);
    },
  });

  // Spec 0009 AC-5: stamped at touch down on the UI thread, sent only when the touch ends as a
  // tap. A flick (the pan) or a slide (the hand's pan, past `TAP_SLOP`) fails the tap.
  const downAt = useSharedValue(0);
  const clearSlid = () => {
    slidRef.current = false;
  };
  const tapped = (stampMs: number) => {
    if (dragged.get() === 1 || slidRef.current) return;
    onTap(cardId, stampMs);
  };
  const tap = useTapGesture({
    testID: `card-tap-${cardId}`,
    maxDistance: TAP_SLOP,
    onBegin: () => {
      'worklet';
      downAt.set(performance.now());
      scheduleOnRN(clearSlid);
    },
    onActivate: () => {
      'worklet';
      scheduleOnRN(tapped, downAt.get());
    },
  });
  const gesture = useCompetingGestures(pan, tap);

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
  // A move held for a slam window waits dimmed (spec 0009 AC-15).
  const dim = slam === 'held' ? slamFx.heldOpacity : 1;
  const style = useAnimatedStyle(() => ({
    opacity: opacity.get() * dim,
    transform: [
      { translateX: (x.get() + shake.get()) * scale - w / 2 },
      { translateY: y.get() * scale - h / 2 + lift.get() },
      { rotateZ: `${rotate.get()}deg` },
    ],
  }));

  const actions =
    slam === 'twin' && slammable ? [...(chainActions ?? []), ...SLAM_ACTIONS] : chainActions;
  return (
    <Animated.View style={[styles.card, { width: w, height: h, zIndex: order }, style]}>
      <GestureDetector gesture={gesture}>
        <View
          ref={spotRef}
          onLayout={spotLayout}
          collapsable={false}
          style={StyleSheet.absoluteFill}
        >
          {slam === 'twin' && <TwinGlow cardId={cardId} />}
          <Card
            cardId={cardId}
            faceUp
            size="md"
            state={state}
            hint={hint}
            labelSuffix={slam === 'twin' ? slamWords.twin : undefined}
            accessibilityActions={actions}
            onAccessibilityAction={
              actions
                ? (e: AccessibilityActionEvent) => onChainAction(cardId, e.nativeEvent.actionName)
                : undefined
            }
            testID={`card-${cardId}`}
          />
        </View>
      </GestureDetector>
    </Animated.View>
  );
}

/**
 * Your twin's glow while its window is open (spec 0009 AC-12): a ring in the card's own color
 * that pulses on the UI thread, steady under Reduce Motion.
 */
function TwinGlow({ cardId }: { cardId: CardId }) {
  const scale = useScale();
  const motion = useMotion();
  const glow = useSharedValue<number>(slamFx.loudPulse[1]);
  useEffect(() => {
    if (motion.reduced) return;
    const half = { ...motion.timing('base'), duration: slamFx.pulseMs };
    glow.set(
      withRepeat(
        withSequence(withTiming(slamFx.loudPulse[0], half), withTiming(slamFx.loudPulse[1], half)),
        -1,
      ),
    );
    return () => cancelAnimation(glow);
  }, [motion, glow]);
  const style = useAnimatedStyle(() => ({ opacity: glow.get() }));
  const tone = cardOf(cardId).color;
  const tint = tone ? color.card[tone].base : color.ui.ink;
  const pad = slamFx.ringStroke[1] * scale;
  return (
    <Animated.View
      pointerEvents="none"
      testID={`twin-glow-${cardId}`}
      style={[
        {
          position: 'absolute',
          left: -pad,
          top: -pad,
          right: -pad,
          bottom: -pad,
          borderRadius: radius.card.md * scale + pad,
          borderWidth: pad,
          borderColor: tint,
          shadowColor: tint,
          shadowOpacity: 1,
          shadowRadius: pad * 2,
          shadowOffset: { width: 0, height: 0 },
        },
        style,
      ]}
    />
  );
}

/** The chain actions a screen reader offers (AC-16). */
const CHAIN_ACTIONS = {
  start: [{ name: 'startChain', label: 'Start chain' }],
  add: [{ name: 'addToChain', label: 'Add to chain' }],
  collected: [
    { name: 'playChain', label: 'Play chain' },
    { name: 'cancelChain', label: 'Cancel chain' },
  ],
} as const satisfies Record<string, readonly AccessibilityActionInfo[]>;
const CHAIN_CANCELLED = 'Chain cancelled';
/** Your twin's slam action (spec 0009 AC-16). */
const SLAM_ACTIONS: readonly AccessibilityActionInfo[] = [
  { name: 'slam', label: slamWords.action },
];
/** Wildfire's aim actions (spec 0008 AC-17). */
const BURN_ACTIONS = {
  burn: [{ name: 'burn', label: 'Burn' }],
  unburn: [{ name: 'unburn', label: 'Unburn' }],
} as const satisfies Record<string, readonly AccessibilityActionInfo[]>;

export function chainAnnouncement(cards: number): string {
  return `Chain, ${cards} ${cards === 1 ? 'card' : 'cards'}`;
}

function announceChain(cards: number): void {
  AccessibilityInfo.announceForAccessibility(chainAnnouncement(cards));
}

/** A JS stamp for a move (spec 0004 AC-16), read when the handler runs, never during render. */
function stamp(): number {
  return performance.now();
}

/** No card under the touch, in the slide's start card shared value. */
const NO_CARD = -1;
const EMPTY: readonly CardId[] = [];

export function Hand({ runner, timeline }: { runner: MatchRunner; timeline: Timeline }) {
  const view = useMatchStore((s) => s.view);
  const hints = useMatchStore((s) => s.hints);
  const chainMap = useMatchStore((s) => s.chainMap);
  const paused = useMatchStore((s) => s.status === 'paused');
  const aimPower = useAimStore((s) => s.power);
  const burnPicked = useAimStore((s) => s.cards);
  const powerCards = useMatchStore((s) => s.hints?.powerCards);
  const aiming = aimPower !== null;
  // Spec 0009: your twin while its window is open (still slammable, or claimed and waiting for
  // the close), and your held move.
  const twin = useMatchStore((s) => {
    const cue = s.slam;
    if (!cue?.open || cue.twin === null) return null;
    if (cue.mine === 'claimed') return cue.twin;
    return cue.mine === 'none' && s.hints?.slammable === cue.twin ? cue.twin : null;
  });
  const canSlam = useMatchStore((s) => s.hints?.slammable ?? null);
  const heldCard = useMatchStore((s) => (s.held?.kind === 'card' ? s.held.cardId : null));
  const scale = useScale();
  // Rematch can deal the same card ids again: the generation in the key replays the deal.
  const generation = useStore(timeline.store).generation;
  const [shake, setShake] = useState<{ id: CardId; n: number } | null>(null);
  /**
   * The chain being collected, mirrored from the UI thread for the card states. It belongs to
   * the hand, stage and pause state it was collected in (`resetKey`), so it reads as empty the
   * moment any of them change (AC-7).
   */
  const [collected, setCollected] = useState<{ key: string; ids: readonly CardId[] }>({
    key: '',
    ids: EMPTY,
  });
  const slidRef = useRef(false);

  useEffect(
    () =>
      runner.onShake((target) => {
        if (typeof target === 'number') setShake((prev) => ({ id: target, n: (prev?.n ?? 0) + 1 }));
      }),
    [runner],
  );

  // Spec 0011 AC-7: the hand as laid out. While a drag is active and cards only arrive, it stays
  // the hand the drag began over; a card leaving ends the hold at once.
  const [dragHold, setDragHold] = useState<readonly CardId[] | null>(null);
  const live = view?.hand ?? EMPTY;
  const holding = dragHold !== null && dragHold.every((id) => live.includes(id));
  const shownHand = holding ? dragHold : live;
  const shownRef = useRef(shownHand);
  useEffect(() => {
    shownRef.current = shownHand;
  }, [shownHand]);
  const drags = useRef(0);
  const onDragStart = () => {
    drags.current += 1;
    if (drags.current === 1) setDragHold(shownRef.current);
  };
  const onDragEnd = () => {
    drags.current = Math.max(0, drags.current - 1);
    if (drags.current === 0) setDragHold(null);
  };

  const order = useMemo(() => sortHand(shownHand), [shownHand]);
  const slots = useMemo(() => handSlots(order.length), [order.length]);
  const current = view?.current ?? null;
  const stage = view?.turn.stage ?? null;
  const hinted = hints?.playable;
  const playableIds = useMemo(() => {
    const deciding = stage === 'choose' || stage === 'drawnDecision';
    return current === 0 && deciding ? (hinted ?? EMPTY) : EMPTY;
  }, [current, stage, hinted]);

  // What the slide worklets read. Written at move speed, never per frame.
  const mapSV = useSharedValue<ChainMap | null>(null);
  const playableSV = useSharedValue<readonly CardId[]>(EMPTY);
  const orderSV = useSharedValue<readonly CardId[]>(EMPTY);
  const slotsSV = useSharedValue<readonly Point[]>([]);
  const cancelYSV = useSharedValue(0);
  const scaleSV = useSharedValue(scale);
  const chainSV = useSharedValue<readonly CardId[]>(EMPTY);
  const startCard = useSharedValue(NO_CARD);
  /** 1 once this slide was cancelled (or never started on a playable card): lift sends nothing. */
  const dead = useSharedValue(0);
  /** 1 while the hand's pan is active, so its end releases the drag hold once. */
  const slideActive = useSharedValue(0);

  useEffect(() => {
    mapSV.set(chainMap);
    playableSV.set(playableIds);
    orderSV.set(order);
    slotsSV.set(slots.map((p) => ({ x: p.x, y: p.y })));
    cancelYSV.set(chainCancelY(order.length));
    scaleSV.set(scale);
  }, [
    chainMap,
    playableIds,
    order,
    slots,
    scale,
    mapSV,
    playableSV,
    orderSV,
    slotsSV,
    cancelYSV,
    scaleSV,
  ]);

  // AC-7: a change to your hand, the stage leaving `choose`, the map going away or pause each
  // cancel a slide in progress. A republish with the same hand and stage does not. Spec 0010
  // AC-6: so does the turn leaving you (a timeout), even with the same hand.
  const mapOn = chainMap !== null;
  const resetKey = `${shownHand.join(',')}|${stage ?? ''}|${mapOn}|${paused}|${current}`;
  const turnSV = useSharedValue(0);
  useEffect(() => {
    turnSV.set(turnSV.get() + 1);
  }, [current, turnSV]);
  const keyRef = useRef(resetKey);
  /** The key the slide worklets stamp on each chain update, so a late one can be told apart. */
  const keySV = useSharedValue(resetKey);
  useEffect(() => {
    keyRef.current = resetKey;
    keySV.set(resetKey);
    chainSV.set(EMPTY);
    dead.set(1);
  }, [resetKey, keySV, chainSV, dead]);
  // Drop a chain from an earlier key for good, so it cannot return when the key does (pause then
  // resume, or `choose` again with the same hand). Setting state while rendering is React's
  // pattern for resetting state when an input changes.
  if (collected.key !== resetKey && collected.ids.length > 0) {
    setCollected({ key: resetKey, ids: EMPTY });
  }
  const chain = collected.key === resetKey ? collected.ids : EMPTY;
  // A slide in progress blocks the meter (spec 0008 AC-12).
  const sliding = chain.length > 0;
  useEffect(() => {
    aimStore.getState().setSliding(sliding);
  }, [sliding]);
  // An update queued on the UI thread can reach JS after the key moved on: drop it, or it would
  // save the old chain under the new key (review minor, AC-7).
  const setChain = (ids: readonly CardId[], key: string = keyRef.current) => {
    if (key === keyRef.current) setCollected({ key, ids });
  };

  const onLift = (ids: readonly CardId[]) => runner.playChain(ids, stamp());
  const markSlid = () => {
    slidRef.current = true;
  };

  const slide = usePanGesture({
    testID: 'hand-slide',
    // Aim mode owns the hand: no slide can start (spec 0008 AC-12).
    enabled: mapOn && !paused && !aiming,
    activeOffsetX: [-handTokens.slideStart, handTokens.slideStart],
    onBegin: (e) => {
      'worklet';
      dead.set(0);
      chainSV.set(EMPTY);
      const s = scaleSV.get();
      startCard.set(cardAt(e.x / s, e.y / s, orderSV.get(), slotsSV.get()) ?? NO_CARD);
    },
    onActivate: () => {
      'worklet';
      scheduleOnRN(markSlid);
      slideActive.set(1);
      scheduleOnRN(onDragStart);
      const first = startCard.get();
      // A press on a card that is not playable never starts a slide (AC-6).
      if (first === NO_CARD || mapSV.get() === null || !playableSV.get().includes(first)) {
        dead.set(1);
        return;
      }
      const started = [first];
      chainSV.set(started);
      scheduleOnRN(setChain, started, keySV.get());
    },
    onUpdate: (e) => {
      'worklet';
      const map = mapSV.get();
      if (dead.get() === 1 || map === null) return;
      const s = scaleSV.get();
      const y = e.y / s;
      if (y > cancelYSV.get()) {
        dead.set(1);
        chainSV.set(EMPTY);
        scheduleOnRN(setChain, EMPTY, keySV.get());
        return;
      }
      const prev = chainSV.get();
      const hit = cardAt(e.x / s, y, orderSV.get(), slotsSV.get());
      const next = slideStep(map, prev, hit, playableSV.get());
      if (next === prev) return;
      chainSV.set(next);
      scheduleOnRN(setChain, next, keySV.get());
    },
    onDeactivate: (e) => {
      'worklet';
      const collected = chainSV.get();
      chainSV.set(EMPTY);
      if (!e.canceled && dead.get() === 0 && collected.length > 0) scheduleOnRN(onLift, collected);
      dead.set(1);
      scheduleOnRN(setChain, EMPTY, keySV.get());
    },
    onFinalize: () => {
      'worklet';
      if (slideActive.get() === 0) return;
      slideActive.set(0);
      scheduleOnRN(onDragEnd);
    },
  });

  if (!view) return null;

  const yours = view.current === 0;
  const playable = new Set(playableIds);
  const chaining = chain.length > 0 && chainMap !== null;
  const slideStates = chaining ? chainStates(chainMap, chain, playableIds) : null;
  const extenders = chaining ? new Set(nextFromMap(chainMap, chain, playableIds)) : null;
  const starters = chainMap && !chaining ? new Set(chainMap.starters) : null;

  /** Which chain actions a card offers right now (AC-16). None in Classic or off turn. */
  const burnable = new Set(aimPower === 'wildfire' ? (powerCards ?? EMPTY) : EMPTY);
  const limit = burnLimit(view.hand.length);
  const chainActionsFor = (cardId: CardId): readonly AccessibilityActionInfo[] | undefined => {
    if (aimPower === 'wildfire') {
      if (burnPicked.includes(cardId)) return BURN_ACTIONS.unburn;
      return burnable.has(cardId) && burnPicked.length < limit ? BURN_ACTIONS.burn : undefined;
    }
    if (aiming || !chainMap) return undefined;
    if (!chaining) return starters?.has(cardId) ? CHAIN_ACTIONS.start : undefined;
    if (chain.includes(cardId)) return CHAIN_ACTIONS.collected;
    if (extenders?.has(cardId)) return CHAIN_ACTIONS.add;
    return undefined;
  };

  const onChainAction = (cardId: CardId, action: string) => {
    if (action === 'slam') {
      if (cardId === twin) runner.slam();
      return;
    }
    if (action === 'burn' || action === 'unburn') {
      if (aimPower === 'wildfire' && burnable.has(cardId))
        aimStore.getState().toggleCard(cardId, limit);
      return;
    }
    if (aiming || !chainMap) return;
    if (action === 'startChain' && !chaining && chainMap.starters.includes(cardId)) {
      setChain([cardId]);
      announceChain(1);
    } else if (action === 'addToChain' && chaining) {
      if (!nextFromMap(chainMap, chain, playableIds).includes(cardId)) return;
      const next = [...chain, cardId];
      setChain(next);
      announceChain(next.length);
    } else if (action === 'playChain' && chaining) {
      const ids = chain;
      setChain(EMPTY);
      runner.playChain(ids, stamp());
    } else if (action === 'cancelChain' && chaining) {
      setChain(EMPTY);
      AccessibilityInfo.announceForAccessibility(CHAIN_CANCELLED);
    }
  };
  // AC-6: the drawn card waiting on Keep sits raised above its slot, drawn on top.
  const raised = yours && view.turn.stage === 'drawnDecision' ? view.drawnCard : null;
  const onTap = (cardId: CardId, stampMs: number) => {
    const aim = aimStore.getState();
    if (aim.power === 'wildfire') {
      if (burnable.has(cardId)) aim.toggleCard(cardId, limit);
      return;
    }
    if (aim.power !== null) return;
    runner.tapCard(cardId, stampMs);
  };
  // A flick plays the card the slide's way: JS stamped, and never a slam (spec 0009 AC-5).
  const onFlick = (cardId: CardId) => {
    if (aimStore.getState().power !== null) return;
    runner.playChain([cardId], stamp());
  };

  return (
    <GestureDetector gesture={slide}>
      <View
        style={[StyleSheet.absoluteFill, { opacity: yours ? 1 : handTokens.idleOpacity }]}
        pointerEvents="box-none"
        testID="hand"
      >
        {order.map((cardId, i) => {
          const base = slots[i];
          if (!base) return null;
          const up = cardId === raised;
          const slam = cardId === twin ? 'twin' : cardId === heldCard ? 'held' : null;
          const rise =
            slam === 'twin' ? slamFx.twinLift : slam === 'held' ? slamFx.heldLift : DRAWN_RAISE;
          const slot = up || slam ? { ...base, y: base.y - rise, rotate: 0 } : base;
          const state: CardStateName =
            aimPower === 'wildfire'
              ? burnState(cardId, burnable, burnPicked, limit)
              : slam === 'twin'
                ? 'playable'
                : slideStates
                  ? (slideStates.get(cardId) ?? 'rest')
                  : playable.has(cardId) && !aiming && slam !== 'held'
                    ? 'playable'
                    : 'rest';
          return (
            <HandCard
              key={`${generation}-${cardId}`}
              cardId={cardId}
              slot={slot}
              order={up || slam ? order.length : i}
              state={state}
              shakeToken={shake?.id === cardId ? shake.n : 0}
              timeline={timeline}
              onTap={onTap}
              onFlick={onFlick}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              turnSV={turnSV}
              slidRef={slidRef}
              slam={slam}
              slammable={cardId === canSlam}
              hint={!aiming && starters !== null && starters.has(cardId) && state === 'playable'}
              chainActions={chainActionsFor(cardId)}
              onChainAction={onChainAction}
            />
          );
        })}
      </View>
    </GestureDetector>
  );
}

/** A card's look in Wildfire aim (AC-13): picked, pickable (glows), or dim. */
function burnState(
  cardId: CardId,
  burnable: ReadonlySet<CardId>,
  picked: readonly CardId[],
  limit: number,
): CardStateName {
  if (picked.includes(cardId)) return 'selected';
  return burnable.has(cardId) && picked.length < limit ? 'playable' : 'disabled';
}

const styles = StyleSheet.create({
  card: { position: 'absolute', left: 0, top: 0 },
});
