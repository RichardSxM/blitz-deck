# Skia Shaders, Uniforms & Effects Performance

For Graphite threading, `select()`, `ShapeBlob`, `Atlas`, `Vertices`, `SkiaGraphiteView`, `PathBuilder`, and Android backing views, see `references/skia-graphite-v3.md`.

## Runtime Effects (SkSL)

### Compile Once

Compile `Skia.RuntimeEffect.Make(sksl)` at module scope or inside `useMemo(..., [])`. Handle `null` cleanly on compile failure.

```ts
import { useMemo } from 'react';
import { Skia } from 'react-native-skia';

const effect = useMemo(() => Skia.RuntimeEffect.Make(sksl), []);
if (!effect) return null;
```

### Attach `<Shader>` Directly — Avoid Extra `<Paint>` Children

Skia draws a node's own paint first and then draws each `<Paint>` child as an additional pass. Wrapping `<Shader>` inside `<Fill><Paint><Shader /></Paint></Fill>` doubles full-screen fill overdraw on every frame.

```tsx
// Good: 1 draw pass
<Fill>
  <Shader source={effect} uniforms={uniforms} />
</Fill>

// Bad: 2 draw passes (default black Fill + Shader Paint)
<Fill>
  <Paint>
    <Shader source={effect} uniforms={uniforms} />
  </Paint>
</Fill>
```

Only use `<Paint>` children when you intentionally want multiple layered fills or strokes on the same shape.

### Keep Uniforms Complete, Flat, and Allocation-Free

- Every `uniform` declared in SkSL must exist in `uniforms` with the exact expected float count; missing or mismatched uniforms throw.
- Pass plain numbers, plain `number[]` arrays, or plain `{ x, y }` objects inside `useDerivedValue`.
  - **Do not** call `Skia.Point(width, height)` or `vec(width, height)` inside per-frame `useDerivedValue`: it allocates a C++ `JsiSkPoint` NativeState wrapper every frame on a UI runtime that GCs rarely.
  - **Do not** pass a `Float32Array` longer than 4 elements as a `<Shader uniforms>` value on native: the native `Uniforms` converter only reads indices `0..3` (for 4-float `SkColor`) on indexable objects and will truncate/throw. Use plain `number[]` for array uniforms (and reserve `Float32Array` for `<Vertices>`).
- Keep uniform objects small; avoid regenerating large JS arrays every frame.

### Animate Uniforms on the UI Thread

Drive time from a shared `useTimestamp(isActive)` (Reanimated 4.4+, pausable) or Skia's `useClock()` (ms since activation). Share one clock across sibling shaders instead of creating one per component.

```tsx
import { Canvas, Fill, Shader, type Uniforms } from 'react-native-skia';
import { useDerivedValue, useTimestamp } from 'react-native-reanimated';

const clock = useTimestamp(isActive);

const uniforms = useDerivedValue<Uniforms>(() => ({
  u_time: clock.get(),
  u_resolution: [width, height],
  u_intensity: intensity.get(),
}));

<Canvas style={{ width, height }}>
  <Fill>
    <Shader source={effect} uniforms={uniforms} />
  </Fill>
</Canvas>;
```

## Graphite Pipeline Compilation Caveat

In Skia v3, common pipelines are precompiled ahead of time and app-specific pipelines are cached in `rnskia/pipelines.bin` across launches. **Pipelines using runtime effects — custom SkSL shaders, `Blur`, `Morphology`, and `Luma` color filters — are not recorded in that cache** and compile lazily on first draw (can take tens to hundreds of milliseconds on a fresh install/launch).

- If a shader or heavy blur enters during a critical transition, pre-warm it offscreen (or render a 1x1 hidden pass) during screen/app setup.

## Color Space, Bit Depth & Color Interpolation

- **Display P3 on Apple:** `<Canvas>` renders in Display P3 by default on wide-gamut Apple displays and sRGB elsewhere. Colors returned by custom SkSL shaders are **unmanaged** (raw RGB looks more saturated in Display P3), and blend modes/blurs differ slightly between P3 and sRGB. Pass `colorSpace="srgb"` on `<Canvas>` when output must match offscreen exports (`drawAsImage`, `MakeOffscreen`, snapshots).
- **Eliminating gradient banding:** Prefer `<Canvas highBitDepth android={{ backingView: 'SurfaceView' }} />` (16-bit float iOS, 10-bit Android) or `dither` over custom shader noise workarounds.
- **Color interpolation in Skia:** Use `interpolateColors` from `react-native-skia` — **not** `interpolateColor` from `react-native-reanimated` (different color storage format).

## Shader & Effect Hygiene

- Normalize coordinates inside SkSL (`float2 uv = xy / u_resolution;`).
- Minimize dynamic branching and avoid unbounded loops in fragment shaders.
- Avoid full-screen `Blur`, `Mask`, `BackdropFilter`, and `saveLayer` (`<Group layer>`) on every animated frame; scope layers tightly with bounds/clipping, or bake static blurred backgrounds into a texture (`useTexture` / `usePictureAsTexture`).
- Keep the scene tree shallow; group shared transforms and paint attributes under `<Group>` instead of repeating them on many leaf nodes.
