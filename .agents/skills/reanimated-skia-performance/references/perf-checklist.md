# Animation & Skia Performance Checklist

## First-Pass Triage

- Is the animation driven off the JS thread (CSS / `SharedValue` / worklets / Graphite), or via React state?
- Is any code reading `shared.get()` / `shared.value` on the JS thread (render, `useEffect`, or event handlers)?
- Are there per-frame JS↔UI crossings (`scheduleOnRN` / `runOnJS`) or blocking sync calls (`runOnUISync` / `runOnRNSync`)?
- Are we allocating native Skia objects (`Skia.Point`, recordings, surfaces, images) or large JS objects per frame without reuse/disposal?
- Are we triggering layout (`width`/`height`/`top`/`left`) every frame instead of transforms?
- Does jank reproduce in a release build (or Android `debugOptimized`)?

## Reanimated & Worklets Checklist

- [ ] State-driven UI uses CSS transitions/animations; hover/press/focus uses CSS pseudo selectors (`:active`, `:hover`, `:focus`).
- [ ] Live animated counters/labels use `<Animated.Text>{sharedValue}</Animated.Text>` (Reanimated 4.8+) instead of React state or `AnimatedTextInput`.
- [ ] Gestures (`Gesture.Pan()`) are memoized (`useMemo`) and `useFrameCallback` callbacks are wrapped in `useCallback` (unless React Compiler handles them).
- [ ] Only one shared `useTimestamp(isActive)` / `useClock()` instance runs per screen (not one per item).
- [ ] Worklet functions are defined once (module scope or `useCallback`), take arguments instead of closing over changing values, and capture granular fields instead of whole objects.
- [ ] `scheduleOnRN(fn, ...args)` / `scheduleOnUI(fn, ...args)` are used (not deprecated `runOnJS`/`runOnUI`), and never inside per-frame loops.
- [ ] Large arrays/typed arrays in shared values use `.modify(...)` in place and lazy `useSharedValue(() => ...)`.
- [ ] Worklets **Bundle Mode** and `strictGlobal: true` are enabled where feasible; `createWorkletRuntime` instances are created once at module scope.
- [ ] For many simultaneously animated RN views: `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` / `IOS_SYNCHRONOUSLY_UPDATE_UI_PROPS` evaluated (and RNGH `Pressable` / `GestureDetector` used for hit-testing transformed views).
- [ ] Simultaneous animated RN components stay below ~100 (low-end Android) / ~500 (iOS); larger counts move to Skia.
- [ ] `CADisableMinimumFrameDurationOnPhone: true` is set in iOS `Info.plist` for 120 fps ProMotion.

## Skia v3 (Graphite) Checklist

- [ ] Imports use `react-native-skia` (not legacy `@shopify/react-native-skia`) and no removed v2 APIs (`debug`, `onSize`, `<SkiaPictureView>`, mutable `SkPath`, `makeImageFromView`).
- [ ] Static props on `<Canvas>` children are shallow-equal across React renders so unchanged scene nodes are not re-recorded (v3.9+).
- [ ] Multi-prop scenes consolidate `N` derived values into 1 grouped shared value + `select(sv, key)`.
- [ ] High-count filled shapes use `Skia.ShapeBlob` + `canvas.drawShapes(blob)` (with `rasterScale: PixelRatio.get()` if recorded into an `SkPicture`).
- [ ] High-count textured sprites use `<Atlas>` + `useRSXformBuffer` (or `react-native-webgpu` instancing at extreme counts).
- [ ] Dynamic meshes use `<Vertices>` with an in-place `Float32Array` + `sv.modify()`.
- [ ] `<SkiaGraphiteView>` / offscreen frame loops enforce: `if (!Skia.gpu.foreground || ctx.pendingFrames >= 2) return;` and immediate `recording.dispose()` after `ctx.submit(recording)`.
- [ ] Static paths use `Skia.Path.*` factories or `Skia.PathBuilder.Make()...build()` in `useMemo`; dynamic paths use `<Group transform>` or `usePathValue`.
- [ ] Android `<Canvas>` sets `android={{ opaque: true }}` when opaque, or `android={{ backingView: 'SurfaceView' }}` for full-screen / high-FPS / `highBitDepth` rectangular scenes.
- [ ] `deviceIndependentFonts` is enabled only when text rotates or scales every frame (off for static / translate-only text).
- [ ] Animated offscreen surfaces use `surface.asImage()` (zero copy) instead of `makeImageSnapshot()`, and depend on `useGpu()` for device-loss recovery.
- [ ] Critical images are pre-uploaded with `useImageAsTexture` / `makeTextureImage({ mipmapped })`.
- [ ] Screen does not mount dozens of small static `<Canvas>` views (each owns a swap chain); batch or use `react-native-webgpu` `<NativeBufferView>`.

## Shaders & Effects Checklist

- [ ] `Skia.RuntimeEffect.Make(sksl)` is compiled once (`useMemo` or module scope).
- [ ] `<Shader>` is a direct child of `<Fill>` / shape (no redundant `<Paint>` wrapper causing double overdraw).
- [ ] Every SkSL `uniform` is provided with plain numbers, `number[]`, or `{ x, y }` (no per-frame `Skia.Point()`, no `Float32Array` > 4 floats in uniforms).
- [ ] First-frame pipeline compile cost for custom runtime effects / `Blur` / `Morphology` / `Luma` is accounted for (not cached in `rnskia/pipelines.bin`).
- [ ] `colorSpace="srgb"` is set on `<Canvas>` if shader colors or blends must match offscreen exports on wide-gamut Apple displays.
- [ ] Heavy GPU effects (`Blur`, `Mask`, `BackdropFilter`, `<Group layer>`) are tightly bounded or baked into static textures.

## Profiling & Dev-Only Traps

- Do **not** look for `<Canvas debug />` (removed in Skia v3). Use:
  - Reanimated `<PerformanceMonitor />` for live JS and UI FPS.
  - Android `debugOptimized` build variant (RN 0.82+) or release builds for trustworthy measurements.
  - Xcode Instruments / Metal System Trace (iOS) and Perfetto / Android GPU Inspector (Android) for Graphite render-thread and GPU timing.
  - `ctx.pendingFrames` on `<SkiaGraphiteView>` to detect GPU backpressure.
- In `__DEV__`, Worklets' `ENABLE_CROSS_RUNTIME_STACK_TRACES` (default `true`) captures scheduling stacks and can heavily slow hot `scheduleOnUI` / `scheduleOnRuntime` paths — disable when benchmarking scheduling throughput in dev.
