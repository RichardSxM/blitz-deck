# Skia v3 (Graphite) Performance & APIs

`react-native-skia` v3 renders with Skia **Graphite** on Dawn (Metal on Apple platforms, Vulkan 1.1 on Android).

> **Version & fallback note:** `@shopify/react-native-skia` stops at v2.14; v3 publishes as `react-native-skia` and requires Reanimated 4 (`react-native-worklets >= 0.7.0`), Android `minSdkVersion >= 26` + Vulkan 1.1, and iOS 15.1+. Stay on `react-native-skia@2` (OpenGL ES) only when you need Android < 26, non-Vulkan hardware, Android TV, or Expo Go.

## How `<Canvas>` Produces Frames in v3

1. **JS thread:** Records the scene into a native display list only on React commits that change scene nodes (v3.9+ skips unchanged nodes via shallow prop equality). Recording never reads shared values on the JS thread.
2. **Reanimated UI thread:** One mapper pushes updated `SharedValue` slots into the native recorder via `SkiaViewApi.applyUpdates`. **The UI thread does not draw.**
3. **Native render thread pool:** Replays the display list into a Graphite frame whenever content changed, running up to one frame ahead of display when needed.
4. **Dedicated present thread:** Presents one frame per display vsync (`CADisplayLink` at up to 120 Hz on ProMotion; `Choreographer` / window draw on Android).

Practical consequence: keep static props on Skia children shallow-equal across React renders (memoize inline arrays/objects/vectors) so React commits do not trigger unnecessary scene re-recordings.

## Removed and Renamed APIs from v2 → v3

Do not emit these removed APIs when writing or auditing v3 code:

| Removed / Old (v2) | v3 Replacement |
| :--- | :--- |
| `@shopify/react-native-skia` | `react-native-skia` |
| `<Canvas debug />`, `androidWarmup` | Removed; use `<PerformanceMonitor />` and native GPU/UI profilers |
| `<Canvas onSize={...} />` | Standard `onLayout`, `useCanvasSize()` (`{ size, onLayout }`), or `ref.current?.size` |
| `<Canvas opaque />` | `<Canvas android={{ opaque: true }} />` (or `backingView: 'SurfaceView'`) |
| `<SkiaPictureView picture={p} />` | `<Canvas><Picture picture={p} /></Canvas>` |
| Mutable `SkPath` (`Skia.Path.Make().moveTo(...)`) | Immutable `SkPath` + `Skia.PathBuilder.Make()...build()` / static `Skia.Path.*` |
| `ref.current.makeImageSnapshotAsync()` | `ref.current.makeImageSnapshot()` (sync GPU image); readbacks are now async Promises |
| `makeImageFromView()`, `Skia.Video()`, `useVideo()`, `NativeBuffer` | `react-native-webgpu` interop (see [WebGPU Interop Pointers](#webgpu-interop-pointers)) |
| `Skia.Surface.Make()`, `Skia.Image.MakeImage()`, `makeNonTextureImage()` | `Skia.Surface.MakeRaster()`, `Skia.Image.MakeRaster()`, `await image.makeRasterImage()` |
| `Skia.Image.MakeImageFromEncoded()`, `Skia.Picture.MakePicture()` | `Skia.Image.MakeFromEncoded()`, `Skia.Picture.Make()` |

## Canvas Sizing Without Extra Renders

- **JS thread:** `const { size, onLayout } = useCanvasSize();` (follows every resize).
- **One-off sync read:** `ref.current?.size` (layout size in points, ignoring transforms).
- **UI thread (zero JS animation renders):** write `onLayout` dimensions into a `SharedValue`:

```tsx
const size = useSharedValue({ width: 0, height: 0 });
<Canvas
  style={{ flex: 1 }}
  onLayout={({ nativeEvent: { layout } }) => {
    size.set({ width: layout.width, height: layout.height });
  }}
/>;
```

## Consolidate Mappers with `select(sv, key)`

Instead of `N` `useDerivedValue` hooks (creating `N` Reanimated mappers), compute one grouped object in a single `SharedValue` / `useDerivedValue` and bind each Skia prop with `select(sv, key)` (1 mapper total).

```tsx
import { Canvas, Circle, select } from 'react-native-skia';
import { useDerivedValue } from 'react-native-reanimated';

const coords = useDerivedValue(() => ({
  x0: 60 + Math.cos(t.get()) * 30,
  y0: 60 + Math.sin(t.get()) * 30,
  x1: 180 - Math.cos(t.get()) * 30,
  y1: 60 + Math.sin(t.get()) * 30,
}));

<Canvas style={{ flex: 1 }}>
  <Circle cx={select(coords, 'x0')} cy={select(coords, 'y0')} r={12} color="cyan" />
  <Circle cx={select(coords, 'x1')} cy={select(coords, 'y1')} r={12} color="magenta" />
</Canvas>;
```

Note: Reanimated only animates top-level shared values (`sv.set(withTiming(...))`), not nested keys inside an object. Drive grouped objects from `useFrameCallback` or one `useDerivedValue` reading individually animated shared values.

## High-Count Rendering Hierarchy

Choose the lowest-overhead batching API that fits your geometry:

### 1. `Skia.ShapeBlob` + `canvas.drawShapes(blob)` (Fastest for Filled Shapes)

For thousands of filled rectangles, rounded rectangles, and circles (particles, scatter plots, grid cells, confetti):
- Automatically rasterizes each distinct shape once into an atlas and draws all instances in **one `drawVertices` call**.
- Retains vertices across frames; `blob.setPosition(i, x, y)` and `blob.setColor(i, color)` patch one shape in place, worklet-safe and allocation-free.
- Fill only (no strokes, shaders, gradients, or per-shape rotation/scale).
- When recording into an `SkPicture`, pass `Skia.ShapeBlob({ rasterScale: PixelRatio.get() })` because picture canvases have an identity scale.
- Draw the `blob` directly (e.g., inside `SkiaGraphiteView`) when animating shapes; an `SkPicture` snapshots positions at record time.

```tsx
const blob = Skia.ShapeBlob();
const cyan = Skia.Color('cyan');
for (let i = 0; i < 10_000; i++) {
  blob.addCircle((i % 100) * 4, Math.floor(i / 100) * 4, 1.5, cyan);
}
// In a worklet frame loop:
blob.setPosition(index, nextX, nextY);
canvas.drawShapes(blob);
```

### 2. `<Atlas>` + `useRSXformBuffer` / `useRectBuffer` (Textured / Rotated Sprites)

- Draws all sprites in one `drawVertices` call on every platform (Graphite lacks Ganesh's `DrawAtlasOp`, so RN Skia polyfills `drawAtlas` to `drawVertices`).
- `useRSXformBuffer` / `useRectBuffer` update buffers in place on the UI thread with zero re-recording.
- Tradeoff in v3: the render thread writes 6 vertices per sprite each frame. Prefer `ShapeBlob` for filled shapes; for extreme textured sprite counts, use WebGPU instancing.

### 3. `<Vertices>` with `Float32Array` (Large Dynamic Meshes)

Pass interleaved `x, y` pairs in a `Float32Array` instead of `Point[]` (single native `memcpy` instead of reading `x`/`y` per object). Mutate in place inside a `SharedValue` via `.modify()`:

```tsx
const vertices = useSharedValue(() => new Float32Array(COLUMNS * ROWS * 2));
useFrameCallback(({ timeSinceFirstFrame }) => {
  'worklet';
  vertices.modify((buf) => {
    'worklet';
    // mutate buf[2 * i], buf[2 * i + 1] in place
    return buf;
  });
});

<Vertices vertices={vertices} mode="triangleStrip" />;
```

## Immediate Mode: `<Picture>` vs `<SkiaGraphiteView>`

- Use **`<Picture picture={derivedPicture} />`** inside `<Canvas>` when only part of a declarative scene has a variable number of draw commands per frame.
- Use **`<SkiaGraphiteView>`** when driving a whole view frame-by-frame from any runtime (JS thread, Reanimated UI runtime via `useFrameCallback`, or a dedicated Worker Runtime via `createWorkletRuntime`).

Mandatory `<SkiaGraphiteView>` rules:
1. **Backpressure:** Recordings are presented in order and never dropped. Skip frames while `ctx.pendingFrames >= 2` or latency and GPU memory grow unbounded.
2. **Dispose immediately:** Call `recording.dispose()` right after `ctx.submit(recording)`. The view holds what it needs; the UI runtime GCs rarely.
3. **Foreground guard:** Skip frames when `!Skia.gpu.foreground` (synchronous on every runtime, flips before `AppState`). Otherwise iOS holds submitted frames in memory until foreground return.
4. **Clear or draw incrementally:** Each recording draws on top of the previous frame (`canvas.clear(...)` when redrawing everything). Static recordings are immutable and can be re-submitted without re-recording.

```tsx
import { useCallback, useEffect, useRef } from 'react';
import { useFrameCallback, useSharedValue } from 'react-native-reanimated';
import {
  Skia,
  SkiaGraphiteView,
  type SkGraphiteContext,
  type SkiaGraphiteViewRef,
} from 'react-native-skia';

const paint = Skia.Paint();
paint.setColor(Skia.Color('cyan'));

export function GraphiteLoop() {
  const ref = useRef<SkiaGraphiteViewRef>(null);
  const ctx = useSharedValue<SkGraphiteContext | null>(null);

  useEffect(() => {
    ctx.set(ref.current?.getContext() ?? null);
  }, [ctx]);

  useFrameCallback(
    useCallback((frame) => {
      'worklet';
      const c = ctx.get();
      if (!c || !Skia.gpu.foreground || c.pendingFrames >= 2) return;
      const canvas = c.beginRecording();
      canvas.clear(Skia.Color('black'));
      const t = frame.timestamp / 1000;
      canvas.drawCircle(c.width / 2 + Math.cos(t) * 80, c.height / 2, 40, paint);
      const recording = c.finishRecording();
      c.submit(recording);
      recording.dispose();
    }, [ctx])
  );

  return <SkiaGraphiteView ref={ref} style={{ flex: 1 }} />;
}
```

## Immutable `SkPath` and `Skia.PathBuilder`

Mutable `SkPath` methods were removed in v2.14.
- **Static shapes:** Use static factories (`Skia.Path.Circle`, `Skia.Path.Rect`, `Skia.Path.RRect`, `Skia.Path.Polygon`, `Skia.Path.MakeFromSVGString`) or `Skia.PathBuilder.Make()...build()` inside `useMemo`.
- **Animating fixed shapes:** Transform `<Group transform={...}>` or `<Path matrix={...}>` instead of rebuilding the path.
- **Path operations:** Static methods returning `SkPath | null`: `Skia.Path.Stroke`, `Skia.Path.Trim`, `Skia.Path.Simplify`, `Skia.Path.Dash`, `Skia.Path.Interpolate`.
- **Dynamic paths in worklets:** Use `usePathValue((builder) => { 'worklet'; ... }, initialPath, postTransform)` or store a reusable `Skia.PathBuilder` in `useSharedValue(() => Skia.PathBuilder.Make())` (`reset()`, draw, `.build()`).
- **Morphing compatible paths:** Use `usePathInterpolation(progress, inputRange, outputPaths)`.

## Android Backing Views (`android` Prop)

| Option | `TextureView` (default) | `SurfaceView` (`android={{ backingView: 'SurfaceView' }}`) |
| :--- | :--- | :--- |
| Compositing | Regular RN view (transforms, clip, z-order, scrollviews, view snapshots) | Punches hole in window (no parent clip/transform/rounded corners; blank in snapshots) |
| Copy / latency | Extra texture copy, ~1 frame latency | Zero copy, lowest latency |
| Adaptive high refresh rate | Follows window | Votes for display's highest refresh rate on Android 11+ while animating |
| Opaque default | `false` — set `android={{ opaque: true }}` when opaque to skip blending (Android 10 still blends) | `true` — needed for `highBitDepth` (10-bit, always opaque) |

`backingView`, `highBitDepth`, and `colorSpace` are read once at mount (remount with a new `key` to switch). `opaque` applies in place.

## Animated Text (`deviceIndependentFonts`)

- `<Text>` caches text blobs natively (v3.10.2).
- By default, glyphs re-rasterize whenever scale or rotation changes. Enable `deviceIndependentFonts` on `<Canvas>` or `<SkiaGraphiteView>` **only** for text that rotates or scales every frame (distance-field glyphs rasterized once; up to 5–7x FPS gain on heavy scenes).
- Leave it off for static or translate-only text (SDF costs more GPU time per glyph and renders slightly softer; glyphs < ~18 px always rasterize normally).

## Images, Offscreen Surfaces, and GPU Lifecycle

- **Cross-thread GPU textures:** In Graphite, GPU textures are shared across threads (JS, UI, Worker Runtimes, any canvas).
- **Pre-upload critical images:** `useImage()` decodes off JS thread into CPU memory and uploads on first draw into a shared 128 MB LRU cache (10s idle eviction). Use `useImageAsTexture()` or `image.makeTextureImage({ mipmapped: true })` to pay upload cost before the first animation frame.
- **Zero-copy animated offscreen surfaces:** Call `surface.asImage()` once instead of `surface.makeImageSnapshot()` every frame (`makeImageSnapshot()` copies the texture). Draw into the surface and `surface.flush()`; never draw the image onto its own surface. Never call `surface.flush(true)` when `!Skia.gpu.foreground` (blocks until app returns).
- **Device loss recovery:** Depend on `const gpu = useGpu()` in `useMemo` (or listen to `Skia.gpu.lost`) so custom offscreen surfaces and GPU textures are recreated after a GPU reset.
- **Async readbacks:** `image.encodeToBytes()`, `encodeToBase64()`, `readPixels()`, and `makeRasterImage()` return Promises and run off the calling thread.
- **Explicit disposal:** Skia objects implement `Disposable` (`dispose()` / `using`). Always dispose short-lived recordings, surfaces, and images created in tight loops or effects.

## WebGPU Interop Pointers

Skia v3 and `react-native-webgpu` share the same Dawn GPU device (`importDevice(Skia.getNativeDevice())`) for zero-copy texture exchange (`Skia.Image.MakeFromGPUTexture`, `Skia.Surface.MakeFromGPUTexture`, `Skia.Image.MakeGPUTextureFromImage`). Upgrade both packages together to match Dawn versions. Reach for `react-native-webgpu` when you hit these triggers:

- **Many small static canvases (icons, thumbnails, list charts):** Each `<Canvas>` owns a swap chain. Render once into a `NativeBufferView` (single buffer, no swap chain) via `Skia.Surface.MakeFromGPUTexture()`.
- **React Native view snapshots (removed `makeImageFromView`):** Use `queue.drawElementImageToTexture()` + `Skia.Image.MakeFromGPUTexture()` (stays on GPU on iOS and Android 13+).
- **Video / camera frames (removed `useVideo` / `NativeBuffer`):** Use `createVideoPlayer()` / `createVideoFrameFromNativeBuffer()` + `queue.copyExternalImageToTexture()` + `Skia.Image.MakeFromGPUTexture()`.
- **Extreme sprite counts beyond `<Atlas>`:** Export the atlas via `Skia.Image.MakeGPUTextureFromImage()`, draw with an instanced WebGPU pipeline (`drawIndexed(6, count)`), and wrap the output texture with `Skia.Image.MakeFromGPUTexture()`.
