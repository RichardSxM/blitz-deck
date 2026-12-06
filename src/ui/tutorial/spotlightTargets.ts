/**
 * Spotlight targets (spec 0013 AC-8): controls register their node under a key with
 * `useSpotlightTarget(key)`; the tutorial's dim layer measures the spotlit key in window
 * coordinates. Registration is a Map write on mount, and a node is measured only while its key
 * is the one in the spotlight, so a real match pays nothing for it.
 *
 * Keys: `hand-card:<id>`, `hand-cards:<id>,<id>…` (one box around those cards), `draw-pile`,
 * `discard-pile`, `blitz-button`, `color-picker`, `blitz-meter`, `fire-power`,
 * `rival-chip:<seat>`, `shot-clock:<seat>`, `bomb-token`, `keep-button`.
 */
import { useCallback, useEffect, useRef } from 'react';
import { AccessibilityInfo, findNodeHandle, type HostInstance } from 'react-native';
import { createStore } from 'zustand/vanilla';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const nodes = new Map<string, { current: HostInstance | null }>();

/** Where the coach bubble sits: the screen half farther from the spotlit target (AC-9). */
export type BubblePlace = 'top' | 'bottom';

/**
 * The spotlit key, a counter bumped whenever its node may have moved (it laid out again), so the
 * dim layer measures again, and the bubble's side. Written by the dim layer and by targets'
 * `onLayout`.
 */
export const spotlightStore = createStore<{
  key: string | null;
  layoutTick: number;
  place: BubblePlace;
}>(() => ({ key: null, layoutTick: 0, place: 'top' }));

/** The bubble goes to the top unless the target's center is in the top half. */
export function bubblePlace(target: Rect | null, areaHeight: number): BubblePlace {
  if (target === null || areaHeight <= 0) return 'top';
  return target.y + target.height / 2 < areaHeight / 2 ? 'bottom' : 'top';
}

function partsOf(key: string): string[] {
  if (key.startsWith('hand-cards:')) {
    return key
      .slice('hand-cards:'.length)
      .split(',')
      .map((id) => `hand-card:${id}`);
  }
  return [key];
}

/** Bumps the layout tick when one of `keys` is spotlit, so the dim layer measures again. */
function touch(keys: readonly string[]): void {
  const spot = spotlightStore.getState();
  if (spot.key === null) return;
  const parts = partsOf(spot.key);
  if (keys.some((k) => parts.includes(k))) {
    spotlightStore.setState({ layoutTick: spot.layoutTick + 1 });
  }
}

/**
 * Registers the node passed to the returned `setNode` (use it as the view's `ref`) under `key`, or under each of several keys (a rival's chip
 * is also its shot clock). Null registers nothing.
 */
export function useSpotlightTarget(key: string | readonly string[] | null): {
  setNode: (node: HostInstance | null) => void;
  onLayout: () => void;
} {
  const holder = useRef<{ current: HostInstance | null }>({ current: null });
  const joined = key === null ? null : typeof key === 'string' ? key : key.join('|');
  useEffect(() => {
    if (joined === null) return;
    const keys = joined.split('|');
    const box = holder.current;
    for (const k of keys) nodes.set(k, box);
    // A target that mounts while spotlit (the color picker opening) gets measured.
    touch(keys);
    return () => {
      for (const k of keys) if (nodes.get(k) === box) nodes.delete(k);
    };
  }, [joined]);
  const setNode = useCallback((node: HostInstance | null) => {
    holder.current.current = node;
  }, []);
  const onLayout = useCallback(() => {
    if (joined !== null) touch(joined.split('|'));
  }, [joined]);
  return { setNode, onLayout };
}

function measureOne(key: string): Promise<Rect | null> {
  const node = nodes.get(key)?.current;
  if (!node) return Promise.resolve(null);
  return new Promise((resolve) => {
    node.measureInWindow((x, y, width, height) => {
      resolve(width > 0 && height > 0 ? { x, y, width, height } : null);
    });
  });
}

/** The key's box in window coordinates, or null when it is not on screen. */
export async function measureTarget(key: string): Promise<Rect | null> {
  const rects = (await Promise.all(partsOf(key).map(measureOne))).filter(
    (r): r is Rect => r !== null,
  );
  if (rects.length === 0) return null;
  const left = Math.min(...rects.map((r) => r.x));
  const top = Math.min(...rects.map((r) => r.y));
  const right = Math.max(...rects.map((r) => r.x + r.width));
  const bottom = Math.max(...rects.map((r) => r.y + r.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Moves screen reader focus to the key's (first) node (spec 0013 AC-16). */
export function focusTarget(key: string): void {
  const [first] = partsOf(key);
  const node = first === undefined ? null : nodes.get(first)?.current;
  const tag = node ? findNodeHandle(node) : null;
  if (tag != null) AccessibilityInfo.setAccessibilityFocus(tag);
}

/** Test only. */
export function registeredSpotlightKeys(): string[] {
  return [...nodes.keys()];
}
