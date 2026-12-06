/**
 * The Settings sheet (spec 0014 AC-2 to AC-5): the title with a close button, then the Sound
 * group (three neon toggles over `settingsStore`), the Help group (How to play) and the About
 * group. Each toggle writes its pref first, then plays the `tap` cue, so turning Sound on is
 * heard and turning it off is silent. Navigation stays in the route.
 */
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useSettings } from '@/stores/settingsStore';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { Icon } from '@/ui/Icon';
import { playPressCue } from '@/ui/pressCue';
import { color, radius, size, space, useScale } from '@/ui/theme';
import { Toggle } from '@/ui/Toggle';

export interface SettingsScreenProps {
  onClose: () => void;
  /** Swaps the sheet for the drill list (AC-5). */
  onHowToPlay: () => void;
}

export function SettingsScreen({ onClose, onHowToPlay }: SettingsScreenProps) {
  const scale = useScale();
  const soundOn = useSettings((s) => s.soundOn);
  const musicOn = useSettings((s) => s.musicOn);
  const hapticsOn = useSettings((s) => s.hapticsOn);
  const setSoundOn = useSettings((s) => s.setSoundOn);
  const setMusicOn = useSettings((s) => s.setMusicOn);
  const setHapticsOn = useSettings((s) => s.setHapticsOn);

  /** The setter runs first, so the cue already reads the new prefs (AC-4). */
  const withCue = (set: (on: boolean) => void) => (next: boolean) => {
    set(next);
    playPressCue('tap');
  };

  return (
    <ScrollView
      testID="settings-screen"
      style={[styles.fill, { backgroundColor: color.ui.surface }]}
      contentContainerStyle={{ padding: space[5] * scale, gap: space[5] * scale }}
    >
      <View style={[styles.header, { gap: space[3] * scale }]}>
        <GameText
          variant="heading"
          color={color.ui.ink}
          accessibilityRole="header"
          style={styles.title}
        >
          Settings
        </GameText>
        <Button
          variant="icon"
          icon={<Icon name="X" />}
          accessibilityLabel="Close"
          testID="settings-close"
          onPress={onClose}
        />
      </View>

      <Group label="Sound">
        <Toggle
          label="Sound effects"
          testID="setting-sound"
          value={soundOn}
          onChange={withCue(setSoundOn)}
        />
        <Toggle
          label="Music"
          testID="setting-music"
          value={musicOn}
          onChange={withCue(setMusicOn)}
        />
        <Toggle
          label="Haptics"
          testID="setting-haptics"
          value={hapticsOn}
          onChange={withCue(setHapticsOn)}
        />
      </Group>

      <Group label="Help">
        <LinkRow
          label="How to play"
          testID="setting-how-to-play"
          role="button"
          icon="Question"
          onPress={onHowToPlay}
        />
      </Group>
    </ScrollView>
  );
}

/** A labelled group: the `ChoiceChips` section label over a Panel style box of rows. */
export function Group({ label, children }: { label: string; children: ReactNode }) {
  const scale = useScale();
  return (
    <View style={{ gap: space[2] * scale }}>
      <GameText
        variant="label"
        color={color.ui.ink}
        accessibilityRole="header"
        style={styles.groupLabel}
      >
        {label}
      </GameText>
      <View
        style={[
          styles.box,
          {
            borderRadius: radius.panel * scale,
            paddingHorizontal: space[4] * scale,
            paddingVertical: space[1] * scale,
          },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

/** A full width tappable row: the label left, an optional icon right. Plays `tap` (AC-5, AC-6). */
export function LinkRow({
  label,
  testID,
  role,
  icon,
  onPress,
}: {
  label: string;
  testID: string;
  role: 'button' | 'link';
  icon?: 'Question';
  onPress: () => void;
}) {
  const scale = useScale();
  return (
    <Pressable
      testID={testID}
      accessibilityRole={role}
      accessibilityLabel={label}
      onPress={() => {
        playPressCue('tap');
        onPress();
      }}
      style={({ pressed }) => [
        styles.row,
        {
          minHeight: Math.max(size.hit.min, size.hit.min * scale),
          gap: space[3] * scale,
          paddingVertical: space[1] * scale,
          opacity: pressed ? 0.6 : 1,
        },
      ]}
    >
      <GameText variant="body" color={color.ui.ink} style={styles.fill}>
        {label}
      </GameText>
      {icon && <Icon name={icon} size={20} color={color.ui.inkDim} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { textTransform: 'uppercase', letterSpacing: 2 },
  groupLabel: { textTransform: 'uppercase', letterSpacing: 2 },
  box: {
    backgroundColor: color.ui.cardBody,
    borderColor: color.ui.surfaceEdge,
    borderWidth: 1,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
});
