/**
 * Power statuses on the table (spec 0008, AC-14, AC-15): the ice crust on a frozen seat and the
 * hex ring around a shielded one. Each is drawn over whatever it wraps (a chip, your hand's top
 * edge, your meter) from `active`, which comes straight from the view.
 *
 * - A status that turns on after the first render forms once the cut in banner is done
 *   (`powerFx.cutInMs`), over `powerFx.effectMs`. One already on at mount shows at once.
 * - The ice shatters when it goes: shards fly out and fade in `powerFx.shatterMs`, inside the
 *   freeze skip's budget. The ring flashes and fades in `powerFx.bounceMs` (a bounce ends it).
 * - Shards follow the effects tier: none when the particle budget is 0 (Reduce Motion or none
 *   left), so the crust only fades. Under Reduce Motion every move is a short fade in place.
 *
 * Every frame runs on the UI thread; React only mounts and unmounts. Both are hidden from
 * screen readers: the wrapped element's label says "frozen" or "shielded".
 */
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useEffects } from '@/render/effects/effects';
import { Icon } from '@/ui/Icon';
import { characters, powerFx, radius, useMotion, useScale } from '@/ui/theme';

const ICE = characters.frostbyte.color;
const SHIELD = characters.aegis.color;

/**
 * Mounted while `active`, plus the length of its exit. `fresh` is true once the status turned on
 * after mount, so it forms with the landing effect rather than showing at once.
 */
function useStatusLife(active: boolean, exitMs: number): { shown: boolean; fresh: boolean } {
  const [shown, setShown] = useState(active);
  const [fresh, setFresh] = useState(false);
  const [prev, setPrev] = useState(active);
  if (active !== prev) {
    setPrev(active);
    if (active) {
      setShown(true);
      setFresh(true);
    }
  }
  useEffect(() => {
    if (active) return;
    const t = setTimeout(() => setShown(false), exitMs);
    return () => clearTimeout(t);
  }, [active, exitMs]);
  return { shown, fresh };
}

/**
 * The status level, 0 to 1: forms on mount (past the cut in when fresh), comes back at once if
 * it turns on again mid exit, and runs `exit` when it turns off.
 */
function useForm(
  active: boolean,
  fresh: boolean,
  exit: (level: SharedValue<number>, reduced: boolean) => void,
): SharedValue<number> {
  const motion = useMotion();
  const level = useSharedValue(fresh ? 0 : 1);
  const formed = useRef(!fresh);

  useEffect(() => {
    if (!active) {
      exit(level, motion.reduced);
      return;
    }
    const form = { ...motion.timing('base'), duration: powerFx.effectMs };
    if (formed.current) {
      level.set(withTiming(1, motion.timing('quick')));
      return;
    }
    formed.current = true;
    level.set(withDelay(powerFx.cutInMs, withTiming(1, form)));
  }, [active, motion, level, exit]);

  return level;
}

const exitIce = (level: SharedValue<number>) => {
  level.set(withTiming(0, { duration: powerFx.shatterMs }));
};

/** One ice shard flying out from the center as the crust goes. */
function Shard({ index, of, burst }: { index: number; of: number; burst: SharedValue<number> }) {
  const scale = useScale();
  const angle = (index / of) * Math.PI * 2 + 0.4;
  const reach = 26 * scale;
  const style = useAnimatedStyle(() => {
    const p = burst.get();
    return {
      opacity: 1 - p,
      transform: [
        { translateX: Math.cos(angle) * reach * p },
        { translateY: Math.sin(angle) * reach * p },
        { rotate: `${(index * 47 + p * 160) % 360}deg` },
      ],
    };
  });
  const s = 6 * scale;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.shard,
        { width: s, height: s, marginLeft: -s / 2, marginTop: -s / 2, backgroundColor: ICE },
        style,
      ]}
    />
  );
}

/**
 * The ice crust (AC-15): a frosted, glowing edge and a snowflake, over a frozen seat's chip or
 * along your hand's top edge. `rounded` follows a chip's corners.
 */
export function IceCrust({
  active,
  rounded = true,
  testID,
}: {
  active: boolean;
  rounded?: boolean;
  testID?: string;
}) {
  const scale = useScale();
  const { particleBudget } = useEffects();
  const life = useStatusLife(active, powerFx.shatterMs);
  if (!life.shown) return null;
  return (
    <IceBody
      active={active}
      fresh={life.fresh}
      rounded={rounded}
      shards={particleBudget > 0 ? powerFx.shards : 0}
      scale={scale}
      testID={testID}
    />
  );
}

function IceBody({
  active,
  fresh,
  rounded,
  shards,
  scale,
  testID,
}: {
  active: boolean;
  fresh: boolean;
  rounded: boolean;
  shards: number;
  scale: number;
  testID?: string;
}) {
  const motion = useMotion();
  const reduced = motion.reduced;
  const level = useForm(active, fresh, exitIce);
  const burst = useSharedValue(0);

  useEffect(() => {
    if (!active && !reduced) burst.set(withTiming(1, { duration: powerFx.shatterMs }));
  }, [active, reduced, burst]);

  const style = useAnimatedStyle(() => {
    const l = level.get();
    return { opacity: l, transform: [{ scale: reduced ? 1 : 0.9 + 0.1 * l }] };
  });
  const pad = powerFx.overlayPad * scale;
  const corner = rounded ? radius.chip : 0;
  return (
    <View
      pointerEvents="none"
      style={[styles.fill, { top: -pad, bottom: -pad, left: -pad, right: -pad }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={testID}
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: corner,
            borderWidth: 2 * scale,
            borderColor: ICE,
            boxShadow: `0px 0px ${10 * scale}px ${ICE}, inset 0px 0px ${12 * scale}px ${ICE}`,
          },
          style,
        ]}
      >
        <View style={[styles.flake, { top: -7 * scale, right: -7 * scale }]}>
          <Icon name="Snowflake" size={14} weight="fill" color={ICE} />
        </View>
      </Animated.View>
      {!active &&
        Array.from({ length: shards }, (_, i) => (
          <Shard key={i} index={i} of={shards} burst={burst} />
        ))}
    </View>
  );
}

/** The hex outline, stretched to the wrapped element's box. */
const HEX = 'M2 50 L14 2 L86 2 L98 50 L86 98 L14 98 Z';

/**
 * The hex ring (AC-15): rises around a shielded seat's chip or your meter, and flashes as it
 * goes (a bounce, or the shield running out).
 */
export function HexRing({ active, testID }: { active: boolean; testID?: string }) {
  const life = useStatusLife(active, powerFx.bounceMs);
  if (!life.shown) return null;
  return <RingBody active={active} fresh={life.fresh} testID={testID} />;
}

const exitRing = (level: SharedValue<number>, reduced: boolean) => {
  const third = powerFx.bounceMs / 3;
  level.set(
    reduced
      ? withTiming(0, { duration: powerFx.bounceMs })
      : withSequence(
          withTiming(1.6, { duration: third }),
          withTiming(0.8, { duration: third }),
          withTiming(0, { duration: third }),
        ),
  );
};

function RingBody({ active, fresh, testID }: { active: boolean; fresh: boolean; testID?: string }) {
  const scale = useScale();
  const reduced = useMotion().reduced;
  const level = useForm(active, fresh, exitRing);
  const style = useAnimatedStyle(() => {
    const l = level.get();
    const on = Math.min(1, l);
    // Above 1 is the exit flash: brighter (the glow stroke) and a little larger.
    return {
      opacity: on,
      transform: [
        { translateY: reduced ? 0 : (1 - on) * 10 * scale },
        { scale: reduced ? 1 : 0.8 + 0.2 * on + 0.15 * Math.max(0, l - 1) },
      ],
    };
  });
  const glow = useAnimatedStyle(() => ({ opacity: 0.35 + 0.65 * Math.max(0, level.get() - 1) }));
  const pad = (powerFx.overlayPad + 3) * scale;
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={testID}
      style={[styles.fill, { top: -pad, bottom: -pad, left: -pad * 2, right: -pad * 2 }, style]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, glow]}>
        <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
          <Path
            d={HEX}
            fill="none"
            stroke={SHIELD}
            strokeWidth={8 * scale}
            strokeOpacity={0.5}
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        </Svg>
      </Animated.View>
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
      >
        <Path
          d={HEX}
          fill="none"
          stroke={SHIELD}
          strokeWidth={2.5 * scale}
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
        />
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { position: 'absolute' },
  flake: { position: 'absolute' },
  shard: { position: 'absolute', left: '50%', top: '50%', borderRadius: 1 },
});
