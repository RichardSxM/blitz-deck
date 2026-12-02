---
name: reanimated-skia-performance
description: "Write and review high-performance React Native animations and 2D graphics using react-native-reanimated (v4.8+), react-native-worklets (v0.14+), and react-native-skia (v3+ Graphite: Canvas, SkiaGraphiteView, ShapeBlob, Atlas, Vertices, runtime effects/shaders). Use for: gesture-driven interactions, spring/timing transitions, CSS transitions/animations/pseudo-selectors, Animated.Text counters, Shared Element Transitions, Skia drawings, animated shader uniforms, immutable PathBuilder/path interpolation, dev-mode tuning panels, and diagnosing animation jank (JS/UI thread stalls, New Architecture commits, per-frame allocations, GPU/Graphite bottlenecks)."
---

# Reanimated + Skia Performance

Target stack: `react-native-skia` v3 (Graphite), `react-native-reanimated` 4.8+, `react-native-worklets` 0.14+.

> **Skia v2 note:** `@shopify/react-native-skia` stops at v2.14. v3 publishes as `react-native-skia` and requires Reanimated 4 (`react-native-worklets >= 0.7.0`), Android API 26+ with Vulkan 1.1, and iOS 15.1+. Stay on `react-native-skia@2` (OpenGL ES) only when you must support Android < API 26, non-Vulkan devices, Android TV, or Expo Go.

## Defaults

- Keep animation state off the JS thread: `useSharedValue`, `useDerivedValue`, worklets. Never read a `SharedValue` on the JS thread (blocking round-trip to UI thread).
- Prefer `shared.get()` / `shared.set()` over `shared.value` (React Compiler safe). Use lazy init `useSharedValue(() => ...)` for expensive objects and `shared.modify(...)` for in-place array/typed-array updates.
- Minimize JS↔UI crossings: use `scheduleOnRN(fn, ...args)` / `scheduleOnUI(fn, ...args)` from `react-native-worklets` (not deprecated curried `runOnJS`/`runOnUI`), and never per frame.
- For Skia v3 `<Canvas>`, avoid per-frame React renders: pass `SharedValue`s or `select(sv, key)` directly to Skia props/uniforms. The UI thread only writes updated values; a native thread pool replays Graphite frames.
- Explicitly `.dispose()` (or use `using`) per-frame Skia NativeState objects (`SkGraphiteRecording`, offscreen images) inside UI/worklet loops; the UI runtime collects garbage rarely.

## Choose the Renderer and Primitive

| Use case | Recommended primitive | Why |
| :--- | :--- | :--- |
| State-driven style change | Reanimated CSS transitions | Declarative, runs in native core, eligible for platform-backed animations |
| Hover, press, or focus feedback | Reanimated CSS pseudo selectors (`:active`, `:hover`, `:focus`) | Zero React state, zero re-renders |
| Keyframe loops (pulse, shimmer) | Reanimated CSS animations (`animationName`) | Declarative keyframes off JS thread |
| Animated numbers / live text | `<Animated.Text>{sharedValue}</Animated.Text>` (v4.8+) | Updates text on UI thread without React re-renders |
| Screen-to-screen hero transition | Shared Element Transitions (`sharedTransitionTag` + `<SharedTransitionBoundary>`) | Default ON in v4.8; moves the live view itself |
| Gestures / physics (< ~100 low-end Android / < ~500 iOS RN views) | `useAnimatedStyle` + `withSpring` / `withTiming` / `withDecay` | Full UI-thread control; add `*_SYNCHRONOUSLY_UPDATE_UI_PROPS` when scaling |
| Fixed-structure 2D drawing / shaders | Retained Skia `<Canvas>` | Zero JS work and zero UI-thread draw cost during animation |
| Many Skia props updated together | `select(groupedSV, 'key')` | 1 Reanimated mapper instead of N |
| Thousands of filled rects, rrects, or circles | `Skia.ShapeBlob` + `canvas.drawShapes(blob)` | 1 `drawVertices` call; keeps vertices across frames |
| Many textured / rotated / scaled sprites | `<Atlas>` + `useRSXformBuffer` | 1 `drawVertices` call; use `react-native-webgpu` instancing at extreme counts |
| Dynamic meshes with thousands of points | `<Vertices>` with `Float32Array` + `sv.modify()` | Single native `memcpy` instead of per-point JSI reads |
| Dynamic draw-command count / custom frame loop | `<Picture>` inside `<Canvas>` or `<SkiaGraphiteView>` | Immediate-mode recording from JS, UI (`useFrameCallback`), or Worker Runtime |
| Many small static drawings (icons, thumbnails) | Batch in one canvas, image snapshot, or `react-native-webgpu` `<NativeBufferView>` | Avoids allocating one swap chain per `<Canvas>` |

## Workflow

1. Define what animates, duration/physics, interruption rules, and input source (state, gesture, scroll, clock).
2. Pick the lightest primitive from the table above (prefer CSS / `<Animated.Text>` / retained `<Canvas>` before imperative loops).
3. Keep one UI-thread data flow (no per-frame `setState`, no JS-thread shared-value reads).
4. Keep static Skia props and gestures memoized (or React Compiler compiled) so React commits stay cold.
5. Run a perf pass in release or Android `debugOptimized` builds (see `references/perf-checklist.md`).

## Patterns

### Shared values (React Compiler safe)

```ts
import { useEffect } from 'react';
import { useSharedValue, withTiming } from 'react-native-reanimated';

const progress = useSharedValue(0);
// Lazy initializer (Reanimated 4.4+) avoids rebuilding on every render:
const points = useSharedValue(() => new Float32Array(2048));

useEffect(() => {
  progress.set(withTiming(1, { duration: 400 }));
}, [progress]);
```

### Reanimated CSS transitions, pseudo selectors, and keyframes

```tsx
import Animated from 'react-native-reanimated';

// Zero-state press/hover transition + state-driven transition
<Animated.View
  style={{
    width: expanded ? 240 : 160,
    opacity: { default: 0.9, ':active': 0.7 },
    transform: { default: [{ scale: 1 }], ':active': [{ scale: 0.96 }] },
    transitionProperty: ['width', 'opacity', 'transform'],
    transitionDuration: 180,
    transitionTimingFunction: 'ease-in-out',
  }}
/>;
```

### Animated text without re-renders (Reanimated 4.8+)

```tsx
import Animated, { useDerivedValue } from 'react-native-reanimated';

const percent = useDerivedValue(() => Math.round(progress.get() * 100));

<Animated.Text style={{ fontVariant: ['tabular-nums'] }}>
  {percent}%
</Animated.Text>;
```

### Memoized gesture-driven animation

Memoize Gesture objects with `useMemo` (or rely on React Compiler) so gestures do not reattach on re-render.

```tsx
import { useMemo } from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

const x = useSharedValue(0);

const gesture = useMemo(
  () =>
    Gesture.Pan()
      .onUpdate((e) => {
        x.set(e.translationX);
      })
      .onEnd(() => {
        x.set(withSpring(0));
      }),
  [x]
);

const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

<GestureDetector gesture={gesture}>
  <Animated.View style={style} />
</GestureDetector>;
```

### Grouped Skia props with `select`

Drive many Skia props from one object `SharedValue` (1 Reanimated mapper instead of N).

```tsx
import { Canvas, Circle, select } from 'react-native-skia';
import { useDerivedValue, useTimestamp } from 'react-native-reanimated';

const clock = useTimestamp(); // Lift and share one instance across the screen
const state = useDerivedValue(() => {
  const t = clock.get() / 1000;
  return { cx: 120 + Math.cos(t) * 60, cy: 120 + Math.sin(t) * 60, r: 24 };
});

<Canvas style={{ flex: 1 }}>
  <Circle
    cx={select(state, 'cx')}
    cy={select(state, 'cy')}
    r={select(state, 'r')}
    color="cyan"
  />
</Canvas>;
```

### Skia shader with animated uniforms

- Compile `Skia.RuntimeEffect.Make(sksl)` once (`useMemo` or module scope).
- Attach `<Shader>` directly inside `<Fill>` (do **not** wrap in `<Paint>`, which adds a second full-screen draw pass).
- Pass plain `[width, height]` instead of allocating `Skia.Point(width, height)` every frame.

```tsx
import { useMemo } from 'react';
import { Canvas, Fill, Shader, Skia, type Uniforms } from 'react-native-skia';
import { useDerivedValue, useTimestamp } from 'react-native-reanimated';

const sksl = `
uniform float2 u_resolution;
uniform float u_time;

half4 main(float2 xy) {
  float2 uv = xy / u_resolution;
  float v = 0.5 + 0.5 * sin(u_time * 0.002 + uv.x * 8.0);
  return half4(v, v * 0.6, 1.0 - v, 1.0);
}
`;

const effect = useMemo(() => Skia.RuntimeEffect.Make(sksl), []);
const clock = useTimestamp(isActive); // Pausable; share one instance across siblings
const uniforms = useDerivedValue<Uniforms>(() => ({
  u_resolution: [width, height],
  u_time: clock.get(),
}));

if (!effect) return null;

<Canvas style={{ width, height }}>
  <Fill>
    <Shader source={effect} uniforms={uniforms} />
  </Fill>
</Canvas>;
```

### Dev-mode tuning panel (sliders)

Keep `__DEV__` sliders in a separate `memo` component, pass `initialValue` as a plain prop (never read `shared.get()` in render), and write slider ticks to `SharedValue`s via `.set()`. See `references/dev-tuning.md`.

## Common Pitfalls

- Reading `shared.get()` / `shared.value` in React render or on the JS thread (blocks JS thread waiting on UI thread; breaks React Compiler).
- Calling `scheduleOnRN(fn)()` as if curried — correct call is `scheduleOnRN(fn, arg1, arg2)`.
- Wrapping `<Shader>` inside `<Fill><Paint><Shader /></Paint></Fill>` (causes 2 full-screen fills per frame).
- Passing `Float32Array` (> 4 floats) to `<Shader uniforms>` on native (truncates to 4 floats and throws); use `Float32Array` for `<Vertices>` instead.
- Mutating `SkPath` directly (removed in Skia v2.14) — use `Skia.PathBuilder`, static `Skia.Path.*` factories, or `usePathValue`.
- Skipping `recording.dispose()`, `pendingFrames >= 2`, or `Skia.gpu.foreground` in `<SkiaGraphiteView>` / offscreen frame loops.
- Using removed v3 props/APIs (`<Canvas debug />`, `onSize`, `<SkiaPictureView>`, `makeImageFromView`).

## References

- Reanimated 4.8+, Worklets 0.14+, Bundle Mode, and New Arch feature flags: `references/reanimated-v4.md`
- Skia v3 Graphite architecture, `SkiaGraphiteView`, `ShapeBlob`, `Atlas`, `Vertices`, `PathBuilder`, Android backing views, and GPU lifecycle: `references/skia-graphite-v3.md`
- Skia SkSL shaders, uniforms, pipeline compilation, and color spaces: `references/skia-shaders.md`
- Dev-mode tuning panels, `<PerformanceMonitor />`, and slow animations: `references/dev-tuning.md`
- Performance diagnostic checklist and profiling guide: `references/perf-checklist.md`
