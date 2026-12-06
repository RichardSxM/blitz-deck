/**
 * The Prism color picker (spec 0004, AC-5): four buttons fanned around the discard, each in its
 * color with its shape and spoken name. Choosing one plays the Prism; a tap outside cancels.
 */
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { COLORS } from '@/engine';
import type { MatchRunner } from '@/match/runner';
import { PICKER, pickerPoints, PILES } from '@/render/table/layout';
import { useMatchStore } from '@/stores/matchStore';
import { GameText } from '@/ui/GameText';
import { useSpotlightTarget } from '@/ui/tutorial/spotlightTargets';
import { color, names, symbol, useScale, useTheme } from '@/ui/theme';

const PROMPT_WIDTH = 160;
/** Half the side of the square that holds all four buttons, around the discard. */
const PICKER_HALF = PICKER.radius * Math.SQRT1_2 + PICKER.button / 2;

/** The picker's buttons as one box, for the tutorial's spotlight (spec 0013 AC-8). */
function PickerSpot() {
  const scale = useScale();
  const { setNode: spotRef, onLayout: spotLayout } = useSpotlightTarget('color-picker');
  return (
    <View
      ref={spotRef}
      onLayout={spotLayout}
      collapsable={false}
      pointerEvents="none"
      style={[
        styles.spot,
        {
          left: (PILES.discard.x - PICKER_HALF) * scale,
          top: (PILES.discard.y - PICKER_HALF) * scale,
          width: PICKER_HALF * 2 * scale,
          height: PICKER_HALF * 2 * scale,
        },
      ]}
    />
  );
}

export function ColorPicker({ runner }: { runner: MatchRunner }) {
  const open = useMatchStore((s) => s.overlay === 'colorPicker');
  const scale = useScale();
  const theme = useTheme();
  if (!open) return null;
  const points = pickerPoints();
  const size = PICKER.button * scale;

  return (
    <View style={StyleSheet.absoluteFill} testID="color-picker">
      <Pressable
        testID="color-picker-backdrop"
        accessibilityRole="button"
        accessibilityLabel="Cancel, keep the Prism"
        onPress={() => runner.cancelColor()}
        style={[StyleSheet.absoluteFill, { backgroundColor: theme.table.vignette }]}
      />
      <PickerSpot />
      <GameText
        variant="label"
        align="center"
        color={color.ui.inkDim}
        style={[
          styles.prompt,
          {
            top: (PILES.discard.y + PICKER.radius + 4) * scale,
            left: (PILES.discard.x - PROMPT_WIDTH / 2) * scale,
            width: PROMPT_WIDTH * scale,
          },
        ]}
      >
        Pick a color
      </GameText>
      {COLORS.map((c, i) => {
        const at = points[i];
        if (!at) return null;
        const tint = color.card[c];
        return (
          <Pressable
            key={c}
            testID={`color-${c}`}
            accessibilityRole="button"
            accessibilityLabel={names.color[c]}
            onPress={() => runner.chooseColor(c, performance.now())}
            style={[
              styles.button,
              {
                left: at.x * scale - size / 2,
                top: at.y * scale - size / 2,
                width: size,
                height: size,
                borderRadius: size / 2,
                borderWidth: 2.5 * scale,
                borderColor: tint.base,
                backgroundColor: tint.dim,
                boxShadow: `0px 0px ${14 * scale}px ${tint.base}`,
              },
            ]}
          >
            <Svg width={22 * scale} height={22 * scale} viewBox="0 0 12 12">
              <Path d={symbol[c].path} fill={tint.base} />
            </Svg>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  button: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  prompt: { position: 'absolute' },
  spot: { position: 'absolute' },
});
