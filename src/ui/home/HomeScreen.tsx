/**
 * The home screen (spec 0006; spec 0007, AC-4): the hero, the Mode, Rivals and Difficulty chip
 * rows with the difficulty hint, and a full width Play that hands `(seats, difficulty, mode)`
 * to the route. In
 * non production variants the dev tools sit below Play inside a ScrollView, so the setup and
 * Play still fill the first screen (AC-1, AC-8). Navigation stays in the route (`onPlay`).
 */
import { useState, type ReactNode } from 'react';
import {
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useEffects } from '@/render/effects/effects';
import { TableBackground } from '@/render/effects/TableBackground';
import { isProduction } from '@/services/variant';
import { useSetupStore, type Difficulty, type MatchMode, type Rivals } from '@/stores/setupStore';
import { Button } from '@/ui/Button';
import { ChoiceChips, type ChoiceOption } from '@/ui/ChoiceChips';
import { DIFFICULTIES, difficultyHint, difficultyLabel } from '@/ui/difficulty';
import { GameText } from '@/ui/GameText';
import { color, space, type as typeTokens, useScale, useTheme } from '@/ui/theme';

import { HomeDevTools } from './HomeDevTools';
import { HomeHero } from './HomeHero';

export { resetIntroForTests } from './HomeHero';

const MODE_OPTIONS: readonly ChoiceOption<MatchMode>[] = [
  { value: 'classic', label: 'Classic', testID: 'mode-classic' },
  { value: 'blitz', label: 'Blitz', testID: 'mode-blitz' },
];

const RIVAL_OPTIONS: readonly ChoiceOption<Rivals>[] = ([1, 2, 3] as const).map((n) => ({
  value: n,
  label: String(n),
  accessibilityLabel: n === 1 ? '1 rival' : `${n} rivals`,
  testID: `rivals-${n}`,
}));

const DIFFICULTY_OPTIONS: readonly ChoiceOption<Difficulty>[] = DIFFICULTIES.map((d) => ({
  value: d,
  label: difficultyLabel(d),
  testID: `difficulty-${d}`,
}));

/** The hint always reserves two caption lines, so nothing below it moves (AC-3). */
const HINT_LINES = 2;
const CAPTION_LINE_HEIGHT = typeTokens.scale.caption.size * 1.4;

export interface HomeScreenProps {
  onPlay: (seats: number, difficulty: Difficulty, mode: MatchMode) => void;
}

export function HomeScreen({ onPlay }: HomeScreenProps) {
  const theme = useTheme();
  const fx = useEffects();
  const scale = useScale();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Seed from the window minus the safe area, so the first frame already has the right height;
  // onLayout then corrects it if the real viewport differs (no relayout under the entrance).
  const [viewport, setViewport] = useState(() => windowHeight - insets.top - insets.bottom);

  const firstScreen = <FirstScreen onPlay={onPlay} />;

  return (
    <View style={[styles.fill, { backgroundColor: theme.table.bg }]} testID="home-screen">
      <TableBackground theme={theme} gridShimmer={fx.gridShimmer} />
      <SafeAreaView style={[styles.fill, { paddingHorizontal: space[5] * scale }]}>
        {isProduction ? (
          firstScreen
        ) : (
          <ScrollView
            testID="home-scroll"
            style={styles.fill}
            contentContainerStyle={styles.grow}
            showsVerticalScrollIndicator={false}
            onLayout={(e: LayoutChangeEvent) => setViewport(e.nativeEvent.layout.height)}
          >
            {/* Fill exactly one screen, so the dev tools start below the fold. */}
            <FirstScreenFrame height={viewport}>{firstScreen}</FirstScreenFrame>
            <HomeDevTools />
          </ScrollView>
        )}
      </SafeAreaView>
    </View>
  );
}

function FirstScreenFrame({ height, children }: { height: number; children: ReactNode }) {
  return <View style={height > 0 ? { height } : styles.fill}>{children}</View>;
}

function FirstScreen({ onPlay }: HomeScreenProps) {
  const scale = useScale();
  const mode = useSetupStore((s) => s.mode);
  const rivals = useSetupStore((s) => s.rivals);
  const difficulty = useSetupStore((s) => s.difficulty);
  const setMode = useSetupStore((s) => s.setMode);
  const setRivals = useSetupStore((s) => s.setRivals);
  const setDifficulty = useSetupStore((s) => s.setDifficulty);

  return (
    <View style={styles.fill}>
      <HomeHero />
      <View style={{ gap: space[5] * scale, paddingBottom: space[5] * scale }}>
        <ChoiceChips
          label="Mode"
          testID="mode-group"
          options={MODE_OPTIONS}
          value={mode}
          onChange={setMode}
        />
        <ChoiceChips
          label="Rivals"
          testID="rivals-group"
          options={RIVAL_OPTIONS}
          value={rivals}
          onChange={setRivals}
        />
        <View style={{ gap: space[2] * scale }}>
          <ChoiceChips
            label="Difficulty"
            testID="difficulty-group"
            options={DIFFICULTY_OPTIONS}
            value={difficulty}
            onChange={setDifficulty}
          />
          <GameText
            variant="caption"
            color={color.ui.inkDim}
            testID="difficulty-hint"
            accessibilityLiveRegion="polite"
            numberOfLines={HINT_LINES}
            style={{ minHeight: CAPTION_LINE_HEIGHT * HINT_LINES * scale }}
          >
            {difficultyHint(difficulty)}
          </GameText>
        </View>
        <Button
          variant="primary"
          label="Play"
          testID="play-button"
          onPress={() => onPlay(rivals + 1, difficulty, mode)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flexGrow: 1 },
});
