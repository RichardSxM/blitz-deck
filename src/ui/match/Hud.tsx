/**
 * The table HUD (spec 0004, AC-8, AC-18): the active color ring around the discard, the
 * direction arrows around both piles, and the `+N` penalty badge on the discard. All three read
 * the match store (truth for the HUD) and animate only on change, through `useMotion()`.
 */
import { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import type { Color } from '@/engine';
import { ARROWS, PENALTY_BADGE, PILES, RING } from '@/render/table/layout';
import { useMatchStore } from '@/stores/matchStore';
import { GameText } from '@/ui/GameText';
import { animateTo, color, names, radius, size, symbol, useMotion, useScale } from '@/ui/theme';

const MD = size.card.md;

/** The words a screen reader hears for the color ring. */
export function ringLabel(active: Color): string {
  return `Color to match: ${names.color[active]}, ${symbol[active].name}`;
}

/** The words a screen reader hears for the arrows. Direction 1 runs clockwise on screen. */
export function directionLabel(direction: 1 | -1): string {
  return direction === 1 ? 'Play goes clockwise' : 'Play goes counterclockwise';
}

/** The penalty badge's spoken label, for example "plus 4 aimed at Nova". */
export function penaltyLabel(amount: number, target: string): string {
  return `plus ${amount} aimed at ${target}`;
}

// ---------------------------------------------------------------------------
// Color ring

function ColorRing() {
  const active = useMatchStore((s) => (s.view && s.status !== 'error' ? s.view.activeColor : null));
  const scale = useScale();
  const motion = useMotion();
  const fade = useSharedValue(0);

  useEffect(() => {
    if (active === null) return;
    fade.set(0);
    fade.set(withTiming(1, motion.timing('quick')));
  }, [active, motion, fade]);

  const style = useAnimatedStyle(() => ({ opacity: fade.get() }));
  if (active === null) return null;

  const tint = color.card[active];
  const w = (MD.width + RING.gap * 2) * scale;
  const h = (MD.height + RING.gap * 2) * scale;
  const corner = (radius.card.md + RING.gap) * scale;
  const mark = RING.symbol * scale;
  return (
    <Animated.View
      pointerEvents="none"
      accessible
      accessibilityRole="text"
      accessibilityLabel={ringLabel(active)}
      testID="color-ring"
      style={[
        styles.abs,
        {
          left: PILES.discard.x * scale - w / 2,
          top: PILES.discard.y * scale - h / 2,
          width: w,
          height: h,
        },
        style,
      ]}
    >
      <View
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: corner,
            borderWidth: RING.stroke * scale,
            borderColor: tint.base,
            boxShadow: `0px 0px ${12 * scale}px ${tint.base}`,
          },
        ]}
      />
      {/* The shape sits on the ring's bottom edge, so color is never the only cue. */}
      <View
        testID={`color-ring-${active}`}
        style={[
          styles.mark,
          {
            left: w / 2 - mark / 2,
            top: h - mark / 2,
            width: mark,
            height: mark,
            borderRadius: mark / 2,
            borderColor: tint.base,
            borderWidth: 1.5 * scale,
            backgroundColor: color.ui.cardBody,
          },
        ]}
      >
        <Svg width={mark * 0.6} height={mark * 0.6} viewBox="0 0 12 12">
          <Path d={symbol[active].path} fill={tint.base} />
        </Svg>
      </View>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// Direction arrows

/** One arc of the ellipse plus its arrowhead, drawn clockwise (screen y points down). */
export function arrowPaths(): { arc: string; head: string }[] {
  const { rx, ry, sweep, head } = ARROWS;
  const pad = head + ARROWS.stroke;
  const cx = rx + pad;
  const cy = ry + pad;
  const at = (deg: number) => {
    const t = (deg * Math.PI) / 180;
    return { x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t), t };
  };
  return [45, 135, 225, 315].map((mid) => {
    const a = at(mid - sweep / 2);
    const b = at(mid + sweep / 2);
    const arc = `M${a.x.toFixed(2)} ${a.y.toFixed(2)} A${rx} ${ry} 0 0 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
    // The tangent for increasing angle, normalized: the way play moves at the arc's end.
    const tx = -rx * Math.sin(b.t);
    const ty = ry * Math.cos(b.t);
    const len = Math.hypot(tx, ty);
    const ux = tx / len;
    const uy = ty / len;
    const tip = { x: b.x + ux * head * 0.6, y: b.y + uy * head * 0.6 };
    const back = { x: b.x - ux * head * 0.6, y: b.y - uy * head * 0.6 };
    const left = { x: back.x - uy * head * 0.55, y: back.y + ux * head * 0.55 };
    const right = { x: back.x + uy * head * 0.55, y: back.y - ux * head * 0.55 };
    const p = (q: { x: number; y: number }) => `${q.x.toFixed(2)} ${q.y.toFixed(2)}`;
    return { arc, head: `M${p(tip)} L${p(left)} L${p(right)} Z` };
  });
}

function DirectionArrows() {
  const direction = useMatchStore((s) => s.view?.direction ?? null);
  const scale = useScale();
  const motion = useMotion();
  const flip = useSharedValue<number>(direction ?? 1);
  const paths = useMemo(() => arrowPaths(), []);

  useEffect(() => {
    if (direction === null) return;
    flip.set(animateTo(direction, motion.spring('snappy')));
  }, [direction, motion, flip]);

  // Mirroring the clockwise drawing left to right turns it counterclockwise.
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: flip.get() }] }));
  if (direction === null) return null;

  const pad = ARROWS.head + ARROWS.stroke;
  const boxW = (ARROWS.rx + pad) * 2;
  const boxH = (ARROWS.ry + pad) * 2;
  const tint = color.ui.surfaceEdge;
  return (
    <Animated.View
      pointerEvents="none"
      accessible
      accessibilityRole="text"
      accessibilityLabel={directionLabel(direction)}
      testID="direction-arrows"
      style={[
        styles.abs,
        {
          left: (ARROWS.center.x - boxW / 2) * scale,
          top: (ARROWS.center.y - boxH / 2) * scale,
          width: boxW * scale,
          height: boxH * scale,
        },
        style,
      ]}
    >
      <Svg width={boxW * scale} height={boxH * scale} viewBox={`0 0 ${boxW} ${boxH}`}>
        {paths.map((p, i) => (
          <Path
            key={`arc-${i}`}
            d={p.arc}
            stroke={tint}
            strokeWidth={ARROWS.stroke}
            strokeLinecap="round"
            fill="none"
          />
        ))}
        {paths.map((p, i) => (
          <Path key={`head-${i}`} d={p.head} fill={tint} />
        ))}
      </Svg>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// Penalty badge

function PenaltyBadge() {
  const amount = useMatchStore((s) =>
    s.status === 'over' ? null : (s.view?.penalty?.amount ?? null),
  );
  const target = useMatchStore((s) => (s.view ? (s.seatMeta[s.view.current]?.name ?? '') : ''));
  const scale = useScale();
  const motion = useMotion();
  const pop = useSharedValue(1);

  useEffect(() => {
    if (amount === null) return;
    pop.set(motion.reduced ? 1 : 1.35);
    pop.set(animateTo(1, motion.spring('bouncy')));
  }, [amount, motion, pop]);

  const style = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  if (amount === null) return null;

  const h = 30 * scale;
  return (
    <Animated.View
      pointerEvents="none"
      accessible
      accessibilityRole="text"
      accessibilityLabel={penaltyLabel(amount, target)}
      testID="penalty-badge"
      style={[
        styles.badge,
        {
          left: PENALTY_BADGE.x * scale - h,
          top: PENALTY_BADGE.y * scale - h / 2,
          minWidth: h * 2,
          height: h,
          borderRadius: h / 2,
          backgroundColor: color.ui.warn,
          boxShadow: `0px 0px ${12 * scale}px ${color.ui.warn}`,
        },
        style,
      ]}
    >
      <GameText variant="heading" family="display" fixed tabular color={color.ui.cardBody}>
        {`+${amount}`}
      </GameText>
    </Animated.View>
  );
}

/** Ring and badge sit over the discard; the arrows go under the piles (rendered first). */
export function HudUnderlay() {
  return <DirectionArrows />;
}

export function HudOverlay() {
  return (
    <>
      <ColorRing />
      <PenaltyBadge />
    </>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  mark: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
});
