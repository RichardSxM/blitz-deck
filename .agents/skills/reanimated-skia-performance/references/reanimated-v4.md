# Reanimated 4.8+ & Worklets 0.14+ Performance

## Core Rules

- Keep animation state on the UI thread with `useSharedValue`, `useDerivedValue`, and `useAnimatedStyle` / `useAnimatedProps`.
- Use `shared.get()` / `shared.set()` over `shared.value` for React Compiler compatibility.
- **Never read a `SharedValue` on the JS thread** (in render, `useEffect`, or JS handlers): a JS-thread read blocks until the UI runtime returns the value.
- Use `useSharedValue(() => expensiveInit())` (v4.4+) to avoid computing initial values on every render.
- Use `shared.modify((val) => { 'worklet'; ...; return val; })` for in-place updates of large arrays, objects, or `Float32Array` without reallocating.
- Replace deprecated `runOnJS` / `runOnUI` with `scheduleOnRN` / `scheduleOnUI` from `react-native-worklets`.
  - `scheduleOnRN` is **not** curried: call `scheduleOnRN(fn, arg1, arg2)`, never `scheduleOnRN(fn)(arg1)`.
  - Pass a function defined in RN Runtime scope (component body or module scope), never a closure created inside a UI worklet.
- Memoize `useFrameCallback` callbacks (`useCallback`) and Gesture Builder objects (`useMemo`) when not using React Compiler so they do not re-register on every render.
- Lift and share a **single** `useTimestamp(isActive)` (v4.4+) instance across sibling components rather than registering one frame callback per component.

## Choose the Right Primitive

| Primitive | Best for | Key v4.3–4.8 notes |
| :--- | :--- | :--- |
| CSS transitions | State-driven style changes | Runs in native core; reacts to render changes, not inline shared values. |
| CSS pseudo selectors | `:hover`, `:active`, `:active-deepest`, `:focus`, `:focus-within` | Zero React state and zero re-renders (v4.5+). |
| CSS animations | Keyframe loops and multi-step sequences | Supports `backgroundImage` gradients (v4.8), `filter` (v4.2), `boxShadow`, SVG props & `Path` `d` morphing (v4.3/4.4+). |
| `<Animated.Text>` children | Live numbers, timers, formatted labels | Accepts `SharedValue<string \| number \| null \| undefined>` directly as children (v4.8+). |
| Shared Element Transitions | Hero transitions across screens/modals/sheets | Enabled by default in v4.8; moves the live view itself. Scope with `<SharedTransitionBoundary>`. |
| `withTiming` / `withSpring` / `withDecay` | Gesture-driven, interruptible, or physics animations | v4 spring defaults: `damping: 120`, `stiffness: 900`, `mass: 4`, `energyThreshold: 6e-9`; presets: `SnappySpringConfig`, `GentleSpringConfig`, `WigglySpringConfig`. `duration`/`dampingRatio` are mutually exclusive with `stiffness`/`damping`. |
| Layout Animations | Mount/unmount/reorder transitions | Light-tree proxy is default since v4.7; lower commit cost in v4.8. |

## Modern Reanimated Patterns

### CSS Pseudo Selectors (Zero React State, v4.5+)

Write interaction states inside each style property; keep transition timing at the top level of `style`.

```tsx
import Animated from 'react-native-reanimated';

<Animated.View
  style={{
    backgroundColor: {
      default: '#b58df1',
      ':hover': '#82cab2',
      ':active': '#5c9f8b',
    },
    transform: {
      default: [{ scale: 1 }],
      ':active-deepest': [{ scale: 0.95 }],
    },
    transitionProperty: ['backgroundColor', 'transform'],
    transitionDuration: [240, 100],
  }}
/>;
```

Caveat: on iOS, views at `opacity <= 0.01` do not receive touches. Use `opacity: { default: 0.02, ':active': 1 }` when revealing on press.

### CSS Animations, Gradients, SVG, and Callbacks

- `backgroundImage` linear/radial gradients animate in `useAnimatedStyle` (v4.7+) and CSS animations/transitions (v4.8+).
- `boxShadow` works cross-platform; prefer it over iOS-only `shadowOffset` / `shadowOpacity` / `shadowRadius`.
- CSS animations and transitions support `react-native-svg` (`Circle`, `Rect`, `Path` `d` morphing, gradients) via `animatedProps` (default ON since v4.4).
- CSS lifecycle callbacks (`onCSSTransitionStart`/`End`/`Cancel`/`Run`, `onCSSAnimationStart`/`End`/`Iteration`/`Cancel`, v4.6+) are component props that run on the JS thread.
  - **Perf caveat:** Attaching any `onCSSTransition*` callback forces that component's transitions onto Reanimated's animation loop, opting it out of Core Animation / Android `ObjectAnimator` routing.

### Animated Text Without Re-renders (v4.8+)

Pass a `SharedValue` or `useDerivedValue` directly as a child of `Animated.Text`. Do not read `.get()` / `.value` in JSX.

```tsx
import Animated, { useDerivedValue, useSharedValue } from 'react-native-reanimated';

const count = useSharedValue(0);
const label = useDerivedValue(() => Math.round(count.get()));

<Animated.Text style={{ fontVariant: ['tabular-nums'] }}>
  Progress: {label}%
</Animated.Text>;
```

- Replaces the legacy `AnimatedTextInput` + `useAnimatedProps` workaround (only keep that fallback if you enable `USE_ANIMATION_BACKEND`, where `Animated.Text` shared-value children do not update yet).
- Pair with `contrastColor(bgColor)` (v4.6+) in worklets for zero-crossing WCAG contrast text colors.

### Shared Element Transitions (Default ON in v4.8+)

Wrap each screen with `<SharedTransitionBoundary isActive={isFocused}>` and assign matching `sharedTransitionTag` strings. Reanimated moves the live view (keeping images/videos/Skia intact).

- Use `SharedTransition.fadeContent()` to cross-fade differing source/target children.
- Use `SharedTransition.custom()` / `.progressAnimation()` for custom motion.
- Android requires `react-native-screens >= 4.28` to avoid startup `MountingCoordinator::pullTransaction` crashes.

### Bridge to JS Only at Boundaries (`scheduleOnRN`)

```ts
import { withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const onComplete = (id: string) => {
  // JS side effect (navigation, analytics, state)
};

progress.set(
  withTiming(1, { duration: 250 }, (finished) => {
    'worklet';
    if (finished) {
      scheduleOnRN(onComplete, itemId);
    }
  })
);
```

## Worklets 0.8–0.14 Performance Practices

### Enable Bundle Mode and Strict Globals

- **Bundle Mode** (`bundleMode: true` in `react-native-worklets/plugin`, stable since Worklets 0.10): executes precompiled Hermes bytecode instead of eval'ing worklet source strings, initializes the UI runtime ahead of time, eliminates RN patches (since 0.8), and supports `importForwarding` for third-party modules. Use `react-native-worklets/plugin-oxc/babel` (v0.13) for faster Rust/Oxc transforms.
- Enable **`strictGlobal: true`** in the plugin options to prevent accidental implicit capture of JS globals into worklet closures.
- If staying in Legacy Eval Mode and hitting Hermes V1 eval memory growth, consider experimental `hermesBytecode: true` (v0.11).

### Minimize Serialization and Cross-Runtime Overhead

- **Reuse worklet functions:** Define worklets at module scope or with `useCallback`. Worklets caches serialized copies by function identity; inline arrow functions re-serialize on every call.
- **Pass arguments instead of closures:** `scheduleOnUI(update, value)` reuses the cached worklet; closing over `value` forces re-serialization.
- **Avoid wrapper worklets:** Call `scheduleOnUI(foo, a, b)` directly instead of `scheduleOnUI(() => { 'worklet'; foo(a, b); })`.
- **Transfer granular values:** Pass `obj.x`, not `obj`. Capturing `obj.x` in a closure copies the entire `obj` graph and freezes the original in `__DEV__`.
- **Reuse Worker Runtimes:** Call `createWorkletRuntime` once at module scope, never per render or handler. Stop cancellable workers with `abortWorkletRuntime` + `abortable: true` (v0.14).
- **Use the target runtime's event loop:** Schedule repeating timers (`setInterval`, `requestAnimationFrame`) inside the target runtime rather than dispatching from RN Runtime timers.
- **Prefer async cross-runtime calls:** Use `runOnUIAsync` / `runOnRuntimeAsync` over blocking `runOnUISync` / `runOnRuntimeSync` / `runOnRNSync`.

### Shared Memory Primitives (Worklets 0.8–0.14)

| Primitive | Model | Use when |
| :--- | :--- | :--- |
| `Serializable` (`createSerializable*`) | One-shot copy (native `ArrayBufferView` path in 0.10; typed variants in 0.14) | Sending config/payload once across runtimes |
| `Shareable` / `SharedValue` | Bound to one Host Runtime; backs `SharedValue` since Reanimated 4.3 (usable from Worker Runtimes too) | One runtime dominates reads/writes (e.g., UI animation loop) |
| `Synchronizable` (`createSynchronizable`) | Unbound C++ state shared across all runtimes | Multiple runtimes read/write at similar frequency; use `{ fixedType: true }` + `setDirty` (v0.13) for serialization-free `number`/`boolean` flags |

## New Architecture Performance & Feature Flags

Configure static flags under `"reanimated": { "staticFeatureFlags": { ... } }` or `"worklets": { "staticFeatureFlags": { ... } }` in `package.json` (requires native rebuild; unsupported in Expo Go).

| Flag | Default | Effect & Tradeoffs |
| :--- | :--- | :--- |
| `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` / `IOS_SYNCHRONOUSLY_UPDATE_UI_PROPS` | `false` | Fast path bypassing `ShadowTree::commit` / Yoga layout for `transform`, `opacity`, `backgroundColor`, `borderColor`, `borderRadius`, `elevation`, `zIndex`, `tintColor`, `outline*`, `shadow*` (up to 4x FPS on many views). **Caveat:** Fabric hit-testing ignores synchronous transforms — use `Pressable` / `GestureDetector` from `react-native-gesture-handler` instead of RN `Pressable`. Keep `TRACK_SYNCHRONOUS_PROPS_IN_LAYOUT_ANIMATIONS` off unless dev logs warn about stale layout/SET starts. |
| `IOS_CSS_CORE_ANIMATION` / `ANDROID_CSS_PLATFORM_TRANSITIONS` | `false` | Experimental: routes CSS transitions for `opacity`, `backgroundColor`, `borderColor`, numeric `borderRadius`, `shadowColor` (+ iOS `shadow*`) to Core Animation / Android `ObjectAnimator` off the loop. Disabled when `onCSSTransition*` callbacks are present. iOS requires uniform border/radius + `overflow: 'hidden'` (or no visible border) and `linear`/cubic-bezier timing. |
| `USE_COMMIT_HOOK_ONLY_FOR_REACT_COMMITS` | `true` (4.3+) | Fixes FPS drops during scroll by skipping non-React commits. |
| `FORCE_REACT_RENDER_FOR_SETTLED_ANIMATIONS` | `true` (4.3+) | Syncs settled animated props back to React to reduce `ShadowNode` cloning. Conflicts with experimental `USE_ANIMATION_BACKEND`. |
| `DISABLE_COMMIT_PAUSING_MECHANISM` | `false` | Eliminates scroll flicker (sticky headers) **only** when paired with React Native's `preventShadowTreeCommitExhaustion` flag (RN 0.81+); enabling alone starves React commits. |
| `IOS_DYNAMIC_FRAMERATE_ENABLED` (Worklets) | `true` | Steps 120 fps down to steady 60 fps under heavy UI load instead of irregular frame drops. Ensure `CADisableMinimumFrameDurationOnPhone: true` in `Info.plist` for 120 fps (default in RN 0.82+). |
| `ENABLE_CROSS_RUNTIME_STACK_TRACES` (Worklets) | `true` (`__DEV__` only) | Attaches scheduling stack traces to worklet errors; disable in dev if profiling hot `scheduleOnUI`/`scheduleOnRuntime` paths. |

## Scaling Threshold

Reanimated handles dozens of animated native views smoothly, but as a rule of thumb avoid animating more than **~100 components on low-end Android** or **~500 on iOS** simultaneously. Above that, move the scene into `react-native-skia` (`ShapeBlob`, `Atlas`, `Vertices`, or `SkiaGraphiteView`).
