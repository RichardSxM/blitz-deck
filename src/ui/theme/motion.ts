/**
 * `useMotion()`: the only source of animation configs (spec 0003, invariant
 * "All animation goes through useMotion()").
 *
 * Reduce Motion is read once at launch (Reanimated's `useReducedMotion`). When it is on, every
 * duration is capped at 160 ms and every spring becomes `quick` timing with no overshoot, so
 * things still move (short fades and slides) instead of snapping. Configs set
 * `ReduceMotion.Never` because this helper already applied the reduced values itself.
 */
import {
  Easing,
  ReduceMotion,
  useReducedMotion,
  withSpring,
  withTiming,
  type AnimationCallback,
  type WithSpringConfig,
  type WithTimingConfig,
} from 'react-native-reanimated';

import { motion, type DurationName, type SpringName } from './tokens';

export type MotionAnimation =
  { kind: 'timing'; config: WithTimingConfig } | { kind: 'spring'; config: WithSpringConfig };

export interface Motion {
  /** True when the OS Reduce Motion setting was on at launch. */
  reduced: boolean;
  timing: (name: DurationName) => WithTimingConfig;
  spring: (name: SpringName) => MotionAnimation;
}

const EASE_OUT = Easing.out(Easing.cubic);

export function timingConfig(name: DurationName, reduced: boolean): WithTimingConfig {
  return {
    duration: reduced ? motion.reduced.duration[name] : motion.duration[name],
    easing: EASE_OUT,
    reduceMotion: ReduceMotion.Never,
  };
}

export function springConfig(name: SpringName, reduced: boolean): MotionAnimation {
  if (reduced) {
    return { kind: 'timing', config: timingConfig(motion.reduced.spring[name], true) };
  }
  return {
    kind: 'spring',
    config: { ...motion.spring[name], reduceMotion: ReduceMotion.Never },
  };
}

export function createMotion(reduced: boolean): Motion {
  return {
    reduced,
    timing: (name) => timingConfig(name, reduced),
    spring: (name) => springConfig(name, reduced),
  };
}

const MOTION_FULL = createMotion(false);
const MOTION_REDUCED = createMotion(true);

export function useMotion(): Motion {
  return useReducedMotion() ? MOTION_REDUCED : MOTION_FULL;
}

/** Runs a `useMotion().spring(...)` result: a spring, or its reduced timing stand in. */
export function animateTo(
  toValue: number,
  animation: MotionAnimation,
  callback?: AnimationCallback,
): number {
  'worklet';
  return animation.kind === 'spring'
    ? withSpring(toValue, animation.config, callback)
    : withTiming(toValue, animation.config, callback);
}
