/**
 * The stress scene (AC-13): the table, 30 `md` cards sweeping across it with their baked glow,
 * and the particle budget (300 on the high tier), measured by `JankMonitor`. Run it for 30
 * seconds on the iPhone 11 in `pnpm start:go:perf` and read the meter: under 1% janky passes.
 * Card motion is a frame clock on the UI thread; React state never drives frames.
 */
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Card } from '@/render/cards/Card';
import { useEffects } from '@/render/effects/effects';
import { ParticleLayer } from '@/render/effects/ParticleLayer';
import { TableBackground } from '@/render/effects/TableBackground';
import type { JankStats } from '@/render/effects/tier';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { size as sizes, space, useScale, useTheme, type CardStateName } from '@/ui/theme';

import { JankMeter } from './JankMeter';

const CARD_COUNT = 30;
const STATES: readonly CardStateName[] = ['rest', 'playable', 'selected', 'rest', 'disabled'];

function StressCard({ index, time }: { index: number; time: SharedValue<number> }) {
  const { width, height } = useWindowDimensions();
  const scale = useScale();
  const w = sizes.card.md.width * scale;
  const h = sizes.card.md.height * scale;
  const phase = index * 0.7;
  const speed = 0.35 + (index % 7) * 0.06;

  const style = useAnimatedStyle(() => {
    const t = time.get() * speed + phase;
    const x = (width - w) / 2 + Math.sin(t) * (width - w) * 0.48;
    const y = (height - h) / 2 + Math.sin(t * 1.3 + index) * (height - h) * 0.4;
    return {
      position: 'absolute',
      left: 0,
      top: 0,
      transform: [
        { translateX: x },
        { translateY: y },
        { rotateZ: `${Math.sin(t * 0.8) * 18}deg` },
      ],
    };
  });

  const cardId = (index * 7) % 106;
  return (
    <Card
      cardId={cardId}
      faceUp={index % 6 !== 5}
      size="md"
      state={STATES[index % STATES.length] ?? 'rest'}
      chosenColor={cardId >= 96 && cardId < 104 ? 'b' : undefined}
      style={style}
      testID={`stress-card-${index}`}
    />
  );
}

export function StressScene({
  stats,
  onClose,
  onToggleTheme,
}: {
  stats: JankStats | null;
  onClose: () => void;
  onToggleTheme: () => void;
}) {
  const theme = useTheme();
  const scale = useScale();
  const fx = useEffects();
  const time = useSharedValue(0);

  useFrameCallback((frame) => {
    'worklet';
    time.set(frame.timeSinceFirstFrame / 1000);
  });

  return (
    <View style={StyleSheet.absoluteFill} testID="stress-scene">
      <TableBackground theme={theme} gridShimmer={fx.gridShimmer} />
      <ParticleLayer budget={fx.particleBudget} />
      {Array.from({ length: CARD_COUNT }, (_, i) => (
        <StressCard key={i} index={i} time={time} />
      ))}
      <SafeAreaView style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <Animated.View
          style={{ padding: space[4] * scale, gap: space[2] * scale }}
          pointerEvents="box-none"
        >
          <JankMeter stats={stats} />
          <View style={{ flexDirection: 'row', gap: space[2] * scale }}>
            <Button
              variant="icon"
              icon={<Icon name="X" />}
              accessibilityLabel="Close stress scene"
              testID="stress-close"
              onPress={onClose}
            />
            <Button
              variant="secondary"
              label="Swap theme"
              testID="stress-theme"
              onPress={onToggleTheme}
            />
          </View>
        </Animated.View>
      </SafeAreaView>
    </View>
  );
}
