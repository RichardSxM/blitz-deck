/**
 * The tutorial's dim layer (spec 0013 AC-8): the table background at 70% over the whole screen,
 * with a rounded cutout around the spotlit control and a pulsing `focus` outline. It takes no
 * touches (the gate decides what passes) and is hidden from screen readers (the table's own
 * labels stay).
 *
 * The spotlit key is the coach step's target, or the color picker while it is open (a Wild's
 * color is part of the same step). It is measured in window coordinates when the key changes,
 * when its node lays out again, and after each batch's animation budget (hands refan after a
 * play). The cutout glides between targets over `motion.duration.base`; with Reduce Motion it
 * cross fades and does not pulse. Pause and the error panel hide it.
 */
import { Canvas, Fill, Group, RoundedRect } from '@shopify/react-native-skia';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';
import {
  cancelAnimation,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useStore } from 'zustand';

import { sumDurations } from '@/match/budget';
import type { MatchRunner } from '@/match/runner';
import { useAimStore } from '@/stores/aimStore';
import { useCoach } from '@/stores/coachStore';
import { useMatchStore } from '@/stores/matchStore';
import { color, playablePulse, tutorial, useMotion, useScale } from '@/ui/theme';

import {
  bubblePlace,
  focusTarget,
  measureTarget,
  spotlightStore,
  type Rect,
} from './spotlightTargets';

/** The outline's dimmest point in its pulse; it peaks at full strength. */
const OUTLINE_LOW = 0.45;
const OUTLINE_WIDTH = 2;
/** Screen reader focus moves to the target this long after the line is announced (AC-16). */
const FOCUS_DELAY_MS = 700;

/** The spotlit key: the color picker while open, else the coach step's target. */
export function useSpotlightKey(): string | null {
  const target = useCoach((s) => s.target);
  const aimTarget = useCoach((s) => s.aimTarget);
  const picker = useMatchStore((s) => s.overlay === 'colorPicker');
  const aiming = useAimStore((s) => s.power !== null);
  if (picker) return 'color-picker';
  return aiming && aimTarget !== null ? aimTarget : target;
}

export function Spotlight({ runner }: { runner: MatchRunner }) {
  const scale = useScale();
  const motion = useMotion();
  const key = useSpotlightKey();
  const hidden = useMatchStore((s) => s.overlay === 'pause' || s.overlay === 'error');
  const screenReader = useMatchStore((s) => s.relaxedClock);
  const tick = useStore(spotlightStore, (s) => s.layoutTick);

  const root = useRef<HostInstance | null>(null);
  const shown = useRef(false);
  const lastKey = useRef<string | null>(null);
  const seq = useRef(0);
  const batchTick = useBatchTick(runner);

  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const w = useSharedValue(0);
  const h = useSharedValue(0);
  const opacity = useSharedValue(0);
  const outline = useSharedValue(1);

  const pad = tutorial.cutoutPad * scale;
  const r = tutorial.cutoutRadius * scale;

  // Publish the key, so targets that lay out while spotlit ask for a measure.
  useEffect(() => {
    spotlightStore.setState({ key });
  }, [key]);
  useEffect(() => () => spotlightStore.setState({ key: null, place: 'top' }), []);

  useEffect(() => {
    const id = ++seq.current;
    const hide = () => {
      shown.current = false;
      opacity.set(withTiming(0, motion.timing('quick')));
      spotlightStore.setState({ place: 'top' });
    };
    if (key === null || hidden) {
      hide();
      return;
    }
    const node = root.current;
    void Promise.all([measureTarget(key), measureRoot(node)]).then(([rect, origin]) => {
      if (id !== seq.current) return;
      if (rect === null || origin === null) {
        hide();
        return;
      }
      const local: Rect = {
        x: rect.x - origin.x - pad,
        y: rect.y - origin.y - pad,
        width: rect.width + pad * 2,
        height: rect.height + pad * 2,
      };
      spotlightStore.setState({ place: bubblePlace(local, origin.height) });
      const moved = key !== lastKey.current;
      lastKey.current = key;
      if (!shown.current || motion.reduced) {
        // Appear in place; with Reduce Motion a new target cross fades (out, jump, in).
        const fadeIn = () => {
          x.set(local.x);
          y.set(local.y);
          w.set(local.width);
          h.set(local.height);
          opacity.set(withTiming(1, motion.timing('quick')));
        };
        if (shown.current && moved) {
          opacity.set(withTiming(0, motion.timing('instant')));
          setTimeout(() => {
            if (id === seq.current) fadeIn();
          }, motion.timing('instant').duration);
        } else {
          fadeIn();
        }
      } else {
        const glide = motion.timing('base');
        x.set(withTiming(local.x, glide));
        y.set(withTiming(local.y, glide));
        w.set(withTiming(local.width, glide));
        h.set(withTiming(local.height, glide));
        opacity.set(withTiming(1, motion.timing('quick')));
      }
      shown.current = true;
      if (screenReader && moved) {
        setTimeout(() => {
          if (id === seq.current) focusTarget(key);
        }, FOCUS_DELAY_MS);
      }
    });
  }, [key, hidden, tick, batchTick, pad, screenReader, motion, x, y, w, h, opacity]);

  // On unmount, move the sequence on so a pending measure, cross fade or focus timer does nothing.
  useEffect(
    () => () => {
      seq.current += 1;
    },
    [],
  );

  useEffect(() => {
    if (motion.reduced) {
      outline.set(1);
      return;
    }
    const pulse = motion.timing(playablePulse.duration);
    outline.set(withRepeat(withSequence(withTiming(OUTLINE_LOW, pulse), withTiming(1, pulse)), -1));
    return () => cancelAnimation(outline);
  }, [motion, outline]);

  return (
    <View
      ref={root}
      collapsable={false}
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="tutorial-spotlight"
    >
      <Canvas style={StyleSheet.absoluteFill}>
        <Group opacity={opacity}>
          <Group layer>
            <Fill color={tutorial.scrim} />
            <RoundedRect
              x={x}
              y={y}
              width={w}
              height={h}
              r={r}
              color={color.ui.focus}
              blendMode="clear"
            />
          </Group>
          <RoundedRect
            x={x}
            y={y}
            width={w}
            height={h}
            r={r}
            color={color.ui.focus}
            style="stroke"
            strokeWidth={OUTLINE_WIDTH * scale}
            opacity={outline}
          />
        </Group>
      </Canvas>
    </View>
  );
}

function measureRoot(node: HostInstance | null): Promise<Rect | null> {
  if (!node) return Promise.resolve(null);
  return new Promise((resolve) => {
    node.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
  });
}

/** A counter bumped once each batch's animations have played (its summed budget). */
function useBatchTick(runner: MatchRunner): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const pending = new Set<ReturnType<typeof setTimeout>>();
    const off = runner.subscribe((batch) => {
      const t = setTimeout(() => {
        pending.delete(t);
        setTick((v) => v + 1);
      }, sumDurations(batch.durations));
      pending.add(t);
    });
    return () => {
      off();
      for (const t of pending) clearTimeout(t);
    };
  }, [runner]);
  return tick;
}
