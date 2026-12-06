/**
 * The gallery's Audio section (spec 0012, AC-19): the three prefs toggles, the active backend,
 * and one button per cue that fires its sound and its haptic. Dev only: the gallery route
 * redirects away in the production variant.
 */
import { useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';

import { backendName, CUE_IDS, cueEntry, playCue, subscribeBackend } from '@/services/audio';
import { haptic } from '@/services/haptics';
import { useSettings } from '@/stores/settingsStore';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { color, space, useScale } from '@/ui/theme';

function Toggle({
  label,
  on,
  onChange,
  testID,
}: {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
  testID: string;
}) {
  return (
    <Button
      variant="secondary"
      role="switch"
      label={`${label}: ${on ? 'On' : 'Off'}`}
      accessibilityLabel={label}
      selected={on}
      testID={testID}
      onPress={() => onChange(!on)}
    />
  );
}

export function AudioPanel() {
  const scale = useScale();
  const soundOn = useSettings((s) => s.soundOn);
  const musicOn = useSettings((s) => s.musicOn);
  const hapticsOn = useSettings((s) => s.hapticsOn);
  const setSoundOn = useSettings((s) => s.setSoundOn);
  const setMusicOn = useSettings((s) => s.setMusicOn);
  const setHapticsOn = useSettings((s) => s.setHapticsOn);
  const backend = useSyncExternalStore(subscribeBackend, backendName);
  const gap = space[2] * scale;

  return (
    <>
      <View style={[styles.row, { gap }]}>
        <Toggle label="Sound" on={soundOn} onChange={setSoundOn} testID="audio-sound-toggle" />
        <Toggle label="Music" on={musicOn} onChange={setMusicOn} testID="audio-music-toggle" />
        <Toggle
          label="Haptics"
          on={hapticsOn}
          onChange={setHapticsOn}
          testID="audio-haptics-toggle"
        />
      </View>
      <View style={[styles.row, { gap }]}>
        <GameText variant="caption" color={color.ui.inkDim}>
          Backend
        </GameText>
        <GameText variant="label" testID="audio-backend">
          {backend}
        </GameText>
      </View>
      <GameText variant="caption" color={color.ui.inkDim}>
        Play every cue
      </GameText>
      <View style={[styles.row, { gap }]}>
        {CUE_IDS.map((id) => (
          <Button
            key={id}
            variant="secondary"
            label={id}
            testID={`cue-${id}`}
            // The cue itself is the sound: no `ui.tap` on top of it.
            cue="none"
            onPress={() => {
              playCue(id);
              const level = cueEntry(id).haptic;
              if (level) haptic(level);
            }}
          />
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
});
