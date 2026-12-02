# Dev-Mode Tuning & Inspection

Use dev-only sliders and built-in Reanimated monitors to tune spring/timing configs and shader uniforms without polluting production bundles or causing scene re-renders.

## Rules

- Gate tuning panels and monitors behind `__DEV__`.
- Isolate tuning UI in a separate `memo` component so slider state never re-renders the animated scene.
- **Never call `shared.get()` / `shared.value` in React render** (even in dev components) — pass `initialValue` as a plain prop and update the `SharedValue` via `.set()` inside event callbacks.
- For shader uniforms: feed `SharedValue` tunables into `useDerivedValue` alongside a pausable `useTimestamp(active)` (or `useClock()`).
- For spring/timing configs: apply updated params on explicit replay or `onSlidingComplete` so springs do not feel sticky mid-drag.

## Minimal Building Block: `DevSlider`

```tsx
import { memo, useState } from 'react';
import { Text, View } from 'react-native';
import Slider from '@react-native-community/slider';
import type { SharedValue } from 'react-native-reanimated';

export const DevSlider = memo(function DevSlider(props: {
  label: string;
  value: SharedValue<number>;
  initialValue: number;
  min: number;
  max: number;
  step?: number;
  onComplete?: () => void;
}) {
  const { label, value, initialValue, min, max, step = 0.01, onComplete } = props;
  const [display, setDisplay] = useState(initialValue);

  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontVariant: ['tabular-nums'] }}>
        {label}: {display.toFixed(3)}
      </Text>
      <Slider
        minimumValue={min}
        maximumValue={max}
        step={step}
        value={display}
        onValueChange={(v) => {
          setDisplay(v);
          value.set(v);
        }}
        onSlidingComplete={onComplete}
      />
    </View>
  );
});
```

Tip (Reanimated 4.8+): to display live UI-thread telemetry (FPS, progress, velocity) without JS state re-renders, render a derived shared value directly inside `<Animated.Text>{metric}</Animated.Text>`.

## Tune a Reanimated v4 Spring

Reanimated v4 physics spring defaults are `damping: 120`, `stiffness: 900`, `mass: 4` (or use presets `SnappySpringConfig`, `GentleSpringConfig`, `WigglySpringConfig`, or duration-based `{ duration, dampingRatio }` — do not mix `stiffness`/`damping` with `duration`/`dampingRatio`).

Keep target toggle state in a JS `useRef` (or worklet) instead of reading `progress.get()` on the JS thread:

```tsx
import { useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';

const replaySpring = (
  progress: SharedValue<number>,
  target: number,
  damping: SharedValue<number>,
  stiffness: SharedValue<number>,
  mass: SharedValue<number>
) => {
  'worklet';
  progress.set(
    withSpring(target, {
      damping: damping.get(),
      stiffness: stiffness.get(),
      mass: mass.get(),
    })
  );
};

// Inside component:
const progress = useSharedValue(0);
const damping = useSharedValue(120);
const stiffness = useSharedValue(900);
const mass = useSharedValue(4);
const targetRef = useRef(0);

const restart = () => {
  targetRef.current = targetRef.current === 0 ? 1 : 0;
  scheduleOnUI(replaySpring, progress, targetRef.current, damping, stiffness, mass);
};

const style = useAnimatedStyle(() => ({
  transform: [{ translateY: (1 - progress.get()) * 40 }],
}));

return (
  <>
    <Animated.View style={[{ height: 60, width: 60, backgroundColor: 'black' }, style]} />

    {__DEV__ && (
      <View style={{ padding: 12, gap: 12 }}>
        <DevSlider label="damping" value={damping} initialValue={120} min={10} max={240} step={5} />
        <DevSlider label="stiffness" value={stiffness} initialValue={900} min={100} max={1800} step={25} />
        <DevSlider label="mass" value={mass} initialValue={4} min={0.5} max={10} step={0.5} />
        <Pressable onPress={restart}>
          <Text>Restart</Text>
        </Pressable>
      </View>
    )}
  </>
);
```

## Tune a Skia Shader Uniform

Use `useTimestamp(active)` (Reanimated 4.4+) so `u_time` advances continuously on the UI thread (do **not** use `performance.now()` inside `useDerivedValue`, which only re-evaluates when a tracked shared value changes).

```tsx
import { useMemo } from 'react';
import { View } from 'react-native';
import { Canvas, Fill, Shader, Skia, type Uniforms } from 'react-native-skia';
import { useDerivedValue, useSharedValue, useTimestamp } from 'react-native-reanimated';

const sksl = `
uniform float2 u_resolution;
uniform float u_time;
uniform float u_intensity;
uniform float u_speed;

half4 main(float2 xy) {
  float2 uv = xy / u_resolution;
  float t = u_time * u_speed;
  float v = 0.5 + 0.5 * sin(t + uv.x * 10.0);
  v = mix(v, v * v, u_intensity);
  return half4(v, v * 0.6, 1.0 - v, 1.0);
}
`;

export function ShaderTuner({ width, height }: { width: number; height: number }) {
  const intensity = useSharedValue(0.6);
  const speed = useSharedValue(0.002);
  const clock = useTimestamp();
  const effect = useMemo(() => Skia.RuntimeEffect.Make(sksl), []);

  const uniforms = useDerivedValue<Uniforms>(() => ({
    u_resolution: [width, height],
    u_time: clock.get(),
    u_intensity: intensity.get(),
    u_speed: speed.get(),
  }));

  if (!effect) return null;

  return (
    <>
      <Canvas style={{ width, height }}>
        <Fill>
          <Shader source={effect} uniforms={uniforms} />
        </Fill>
      </Canvas>

      {__DEV__ && (
        <View style={{ padding: 12, gap: 12 }}>
          <DevSlider label="intensity" value={intensity} initialValue={0.6} min={0} max={1} step={0.01} />
          <DevSlider label="speed" value={speed} initialValue={0.002} min={0.0005} max={0.01} step={0.0005} />
        </View>
      )}
    </>
  );
}
```

## Built-in Dev Inspection Tools

- **Live JS & UI FPS overlay:** Mount Reanimated's `<PerformanceMonitor />` in `__DEV__` (replaces Skia v2's removed `<Canvas debug />` prop).
- **Slow animations (10x slowdown):**
  - iOS Simulator: **Debug → Slow Animations** (Reanimated detects it automatically).
  - Android Emulator / Dev build: Dev Menu → **Toggle slow animations (Reanimated)**, or call `toggleSlowAnimationsOnUIRuntime` from `react-native-worklets`.
- **Realistic Android dev perf:** Use React Native's `debugOptimized` build variant (RN 0.82+) before drawing conclusions from debug FPS.
