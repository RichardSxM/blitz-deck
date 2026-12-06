/**
 * The Settings sheet (spec 0014 AC-2 to AC-5): the title with a close button, then the Sound
 * group (three neon toggles over `settingsStore`), the Help group (How to play) and the About
 * group (the legal rows once #19 sets their URLs, AC-6, and the version line, AC-7). Each
 * toggle writes its pref first, then plays the `tap` cue, so turning Sound on is heard and
 * turning it off is silent. Navigation stays in the route.
 */
import { Children, useRef, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { getAppInfo } from '@/services/appInfo';
import { isLegalUrl, LEGAL_URLS, openLegalPage, type LegalKind } from '@/services/legal';
import { useSettings } from '@/stores/settingsStore';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { Icon } from '@/ui/Icon';
import { playPressCue } from '@/ui/pressCue';
import { color, radius, size, space, useScale } from '@/ui/theme';
import { Toggle } from '@/ui/Toggle';

import { appVersionLabel } from './appVersion';

const LEGAL_ROWS: readonly { kind: LegalKind; label: string; testID: string }[] = [
  { kind: 'privacy', label: 'Privacy policy', testID: 'setting-privacy' },
  { kind: 'terms', label: 'Terms of use', testID: 'setting-terms' },
];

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

      <About />
    </ScrollView>
  );
}

/**
 * The About group (AC-6, AC-7): a row per legal page whose URL is set, then the version line.
 * With no URL set the group is just the version line. The rows share one guard, so a tap burst
 * opens one browser; it clears when `openLegalPage` settles (a sheet gets no focus event).
 */
function About() {
  const scale = useScale();
  const opening = useRef(false);
  const rows = LEGAL_ROWS.filter((row) => isLegalUrl(LEGAL_URLS[row.kind]));

  const open = (kind: LegalKind) => {
    if (opening.current) return;
    opening.current = true;
    void openLegalPage(kind).finally(() => {
      opening.current = false;
    });
  };

  return (
    <Group
      label="About"
      footer={
        <GameText
          variant="caption"
          color={color.ui.inkDim}
          testID="settings-version"
          style={{ paddingTop: space[2] * scale }}
        >
          {appVersionLabel(getAppInfo())}
        </GameText>
      }
    >
      {rows.map((row) => (
        <LinkRow
          key={row.kind}
          label={row.label}
          testID={row.testID}
          role="link"
          onPress={() => open(row.kind)}
        />
      ))}
    </Group>
  );
}

/**
 * A labelled group: the `ChoiceChips` section label over a Panel style box of rows. With no rows
 * the box is left out, so an empty group never draws an empty frame; `footer` sits below.
 */
function Group({
  label,
  children,
  footer,
}: {
  label: string;
  children?: ReactNode;
  footer?: ReactNode;
}) {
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
      {Children.count(children) > 0 && (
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
      )}
      {footer}
    </View>
  );
}

/** A full width tappable row: the label left, an optional icon right. Plays `tap` (AC-5, AC-6). */
function LinkRow({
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
