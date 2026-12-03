/**
 * The cut in banner (spec 0008, AC-14): every `powerFired`, yours or a rival's, sweeps a band
 * across the table with the firer's emblem and the power's name in caps ("FREEZE!") in the
 * character's color, for `powerFx.cutInMs`; the landing effect follows (`PowerFx`, and the
 * status overlays). It starts with its event's offset in the batch.
 *
 * The band slides in from the left, holds, and leaves to the right on the UI thread; under
 * Reduce Motion it fades in place in the same time. Each fire is announced politely
 * ("Volt fired Freeze at you").
 */
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import type { MatchRunner } from '@/match/runner';
import { powerMoments, type PowerMoment } from '@/render/effects/PowerFx';
import { BANNER, TABLE } from '@/render/table/layout';
import { matchStore } from '@/stores/matchStore';
import { CharacterEmblem } from '@/ui/CharacterEmblem';
import { GameText } from '@/ui/GameText';
import { characters, color, powerFx, powerWords, space, useMotion, useScale } from '@/ui/theme';

type Fired = Extract<PowerMoment, { kind: 'fired' }>;

/** The screen reader line for a fire: "Volt fired Freeze at you", "You fired Wildfire". */
export function fireLine(m: Fired, names: readonly string[]): string {
  const who = m.seat === 0 ? 'You' : (names[m.seat] ?? `Seat ${m.seat}`);
  const power = characters[m.characterId].powerName;
  if (m.target === null) {
    return powerWords.firedSelf.replace('{who}', who).replace('{power}', power);
  }
  const target = m.target === 0 ? powerWords.you : (names[m.target] ?? `Seat ${m.target}`);
  return powerWords.firedAt
    .replace('{who}', who)
    .replace('{power}', power)
    .replace('{target}', target);
}

/** The banner's words: the power's name in caps ("FREEZE!"). */
export function bannerText(m: Pick<Fired, 'characterId'>): string {
  return powerWords.fired.replace('{power}', characters[m.characterId].powerName.toUpperCase());
}

function Band({ moment }: { moment: Fired }) {
  const scale = useScale();
  const motion = useMotion();
  const reduced = motion.reduced;
  const look = characters[moment.characterId];
  // 0 off left, 1 in place, 2 off right.
  const at = useSharedValue(reduced ? 1 : 0);
  const fade = useSharedValue(0);

  useEffect(() => {
    const total = powerFx.cutInMs;
    const edge = Math.round(total * 0.25);
    const hold = total - edge * 2;
    fade.set(
      withSequence(
        withTiming(1, { duration: edge }),
        withTiming(1, { duration: hold }),
        withTiming(0, { duration: edge }),
      ),
    );
    if (!reduced) {
      at.set(
        withSequence(
          withTiming(1, { ...motion.timing('quick'), duration: edge }),
          withTiming(1.15, { duration: hold }),
          withTiming(2, { duration: edge }),
        ),
      );
    }
  }, [at, fade, motion, reduced]);

  const width = TABLE.width * scale;
  const style = useAnimatedStyle(() => ({
    opacity: fade.get(),
    transform: [{ translateX: (at.get() - 1) * width }, { skewX: reduced ? '0deg' : '-8deg' }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      testID="power-banner"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.band,
        {
          top: (BANNER.y - BANNER.height / 2) * scale,
          height: BANNER.height * scale,
          width,
          gap: space[3] * scale,
          backgroundColor: color.ui.surface,
          borderColor: look.color,
          borderTopWidth: 2 * scale,
          borderBottomWidth: 2 * scale,
          boxShadow: `0px 0px ${18 * scale}px ${look.color}`,
        },
        style,
      ]}
    >
      <CharacterEmblem id={moment.characterId} size={powerFx.bannerEmblem} />
      <GameText
        variant="title"
        numberOfLines={1}
        color={look.color}
        glow={{ color: look.color, radius: 12 }}
        testID="power-banner-text"
      >
        {bannerText(moment)}
      </GameText>
    </Animated.View>
  );
}

interface Shown {
  key: number;
  moment: Fired;
}

export function PowerBanner({ runner }: { runner: MatchRunner }) {
  const [shown, setShown] = useState<Shown | null>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const generation = useRef(-1);
  const nextKey = useRef(0);

  useEffect(() => {
    const pending = timers.current;
    const later = (ms: number, fn: () => void) => {
      const handle = setTimeout(() => {
        pending.delete(handle);
        fn();
      }, ms);
      pending.add(handle);
    };
    const unsubscribe = runner.subscribe((batch) => {
      if (batch.generation !== generation.current) {
        generation.current = batch.generation;
        for (const handle of pending) clearTimeout(handle);
        pending.clear();
        setShown(null);
      }
      for (const moment of powerMoments(batch)) {
        if (moment.kind !== 'fired') continue;
        later(moment.delayMs, () => {
          const names = matchStore.getState().seatMeta.map((m) => m.name);
          AccessibilityInfo.announceForAccessibilityWithOptions(fireLine(moment, names), {
            queue: true,
            priority: 'low',
          });
          const key = ++nextKey.current;
          setShown({ key, moment });
          later(powerFx.cutInMs, () => setShown((s) => (s?.key === key ? null : s)));
        });
      }
    });
    return () => {
      unsubscribe();
      for (const handle of pending) clearTimeout(handle);
      pending.clear();
    };
  }, [runner]);

  if (!shown) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Band key={shown.key} moment={shown.moment} />
    </View>
  );
}

const styles = StyleSheet.create({
  band: {
    position: 'absolute',
    left: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
