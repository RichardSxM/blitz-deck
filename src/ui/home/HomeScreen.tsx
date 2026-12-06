/**
 * The home screen (spec 0006; spec 0007, AC-4; spec 0008, AC-9): the hero, the Mode row with
 * the character tile and its one line hint, the Rivals and Difficulty chip rows with the
 * difficulty hint, and a full width Play that hands `(seats, difficulty, mode, character)` to
 * the route. In
 * non production variants the dev tools sit below Play inside a ScrollView, so the setup and
 * Play still fill the first screen (AC-1, AC-8). Navigation stays in the route (`onPlay`).
 * Spec 0015: the level badge sits top left, and a locked saved pick shows and plays as Random.
 */
import { useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useEffects } from '@/render/effects/effects';
import { TableBackground } from '@/render/effects/TableBackground';
import { playablePick } from '@/match/progression';
import { isProduction } from '@/services/variant';
import { useProfile } from '@/stores/profileStore';
import {
  useSetupStore,
  type CharacterPick,
  type Difficulty,
  type MatchMode,
  type Rivals,
} from '@/stores/setupStore';
import { Button } from '@/ui/Button';
import { ChoiceChips, type ChoiceOption } from '@/ui/ChoiceChips';
import { DIFFICULTIES, difficultyHint, difficultyLabel } from '@/ui/difficulty';
import { GameText } from '@/ui/GameText';
import { Icon } from '@/ui/Icon';
import { playPressCue } from '@/ui/pressCue';
import { color, size, space, type as typeTokens, useScale, useTheme } from '@/ui/theme';

import { CharacterTile, characterHint } from './CharacterTile';
import { HomeDevTools } from './HomeDevTools';
import { HomeHero } from './HomeHero';
import { LevelBadge } from './LevelBadge';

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
  onPlay: (
    seats: number,
    difficulty: Difficulty,
    mode: MatchMode,
    character: CharacterPick,
  ) => void;
  /** Opens the `/characters` picker sheet (spec 0008 AC-9). */
  onPickCharacter?: () => void;
  /** Opens the drill list, `/tutorial?replay=1` (spec 0013 AC-15). */
  onHowToPlay?: () => void;
  /** Opens the `/settings` sheet (spec 0014 AC-1). */
  onOpenSettings?: () => void;
  /** Opens `/profile` from the level badge (spec 0015 AC-10). */
  onOpenProfile?: () => void;
}

const NOOP = () => undefined;

export function HomeScreen({
  onPlay,
  onPickCharacter = NOOP,
  onHowToPlay = NOOP,
  onOpenSettings = NOOP,
  onOpenProfile = NOOP,
}: HomeScreenProps) {
  const theme = useTheme();
  const fx = useEffects();
  const scale = useScale();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Seed from the window minus the safe area, so the first frame already has the right height;
  // onLayout then corrects it if the real viewport differs (no relayout under the entrance).
  const [viewport, setViewport] = useState(() => windowHeight - insets.top - insets.bottom);

  const firstScreen = (
    <FirstScreen onPlay={onPlay} onPickCharacter={onPickCharacter} onHowToPlay={onHowToPlay} />
  );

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
      {/* Spec 0015 AC-10: the level badge mirrors the gear, top left inside the safe area. */}
      <LevelBadge
        onPress={onOpenProfile}
        style={{ top: insets.top + space[2] * scale, left: insets.left + space[2] * scale }}
      />
      {/* Spec 0014 AC-1: over the hero's empty top right corner, inside the safe area. */}
      <SettingsGear
        onPress={onOpenSettings}
        style={{ top: insets.top + space[2] * scale, right: insets.right + space[2] * scale }}
      />
    </View>
  );
}

/** The Settings entry (spec 0014 AC-1): a quiet Ink Dim gear, 44 square, no intro animation. */
function SettingsGear({
  onPress,
  style,
}: {
  onPress: () => void;
  style: { top: number; right: number };
}) {
  const scale = useScale();
  const hit = Math.max(size.hit.min, size.hit.min * scale);
  return (
    <Pressable
      testID="settings-button"
      accessibilityRole="button"
      accessibilityLabel="Settings"
      onPress={() => {
        playPressCue('tap');
        onPress();
      }}
      style={({ pressed }) => [
        styles.gear,
        style,
        { width: hit, height: hit, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Icon name="GearSix" color={color.ui.inkDim} />
    </Pressable>
  );
}

function FirstScreenFrame({ height, children }: { height: number; children: ReactNode }) {
  return <View style={height > 0 ? { height } : styles.fill}>{children}</View>;
}

function FirstScreen({
  onPlay,
  onPickCharacter,
  onHowToPlay,
}: Required<Omit<HomeScreenProps, 'onOpenSettings' | 'onOpenProfile'>>) {
  const scale = useScale();
  const mode = useSetupStore((s) => s.mode);
  const rivals = useSetupStore((s) => s.rivals);
  const difficulty = useSetupStore((s) => s.difficulty);
  // Spec 0015 AC-13: a saved pick you do not own shows and plays as Random.
  const saved = useSetupStore((s) => s.character);
  const owned = useProfile((s) => s.owned);
  const character = playablePick(saved, owned);
  const blitz = mode === 'blitz';
  const setMode = useSetupStore((s) => s.setMode);
  const setRivals = useSetupStore((s) => s.setRivals);
  const setDifficulty = useSetupStore((s) => s.setDifficulty);

  return (
    <View style={styles.fill}>
      <HomeHero />
      <View style={{ gap: space[5] * scale, paddingBottom: space[5] * scale }}>
        <View style={{ gap: space[1] * scale }}>
          <ChoiceChips
            label="Mode"
            testID="mode-group"
            options={MODE_OPTIONS}
            value={mode}
            onChange={setMode}
            trailing={<CharacterTile pick={character} blitz={blitz} onPress={onPickCharacter} />}
          />
          {/* One reserved line in both modes, so nothing below moves (spec 0008 AC-9). */}
          <GameText
            variant="caption"
            color={color.ui.inkDim}
            testID="character-hint"
            numberOfLines={1}
            style={{ minHeight: CAPTION_LINE_HEIGHT * scale }}
          >
            {characterHint(character, blitz)}
          </GameText>
        </View>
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
          cue="go"
          testID="play-button"
          onPress={() => onPlay(rivals + 1, difficulty, mode, character)}
        />
        <HowToPlayLink onPress={onHowToPlay} />
      </View>
    </View>
  );
}

/** A secondary text button under Play (spec 0013 AC-15): no tube, Dusk Ink, 44 pt tall. */
function HowToPlayLink({ onPress }: { onPress: () => void }) {
  const scale = useScale();
  return (
    <Pressable
      testID="how-to-play-link"
      accessibilityRole="link"
      accessibilityLabel="How to play"
      onPress={() => {
        playPressCue('tap');
        onPress();
      }}
      style={({ pressed }) => [
        styles.link,
        { minHeight: Math.max(size.hit.min, size.hit.min * scale), opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <GameText variant="label" color={color.ui.inkDim}>
        How to play
      </GameText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  link: { alignSelf: 'center', justifyContent: 'center', paddingHorizontal: space[4] },
  grow: { flexGrow: 1 },
  gear: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
});
