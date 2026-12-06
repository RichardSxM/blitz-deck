/**
 * Your fire control and aim mode (spec 0008 AC-12, AC-13, AC-17).
 *
 * `FireControl` is your Blitz Meter with your character's emblem beside it. With a full meter
 * and a power that can fire (`hints.canFirePower`) it becomes the `fire-power` button: a tap
 * (or the "Fire {power}" action) enters aim mode and sends nothing. With a full meter but a
 * `fireBlock` it stays dim, and a tap shows the reason line for `reasonLineMs`.
 *
 * `AimBar` shows while aiming: the prompt, Back (`power-cancel`) and, for Shield and Wildfire,
 * the confirm button (`power-confirm`). Freeze and Steal fire from a rival chip, Wildfire's cards
 * are picked in the hand. Aim mode ends with nothing sent on Back, pause, any change to your
 * hand, or the stage leaving `choose` (`useAimGuard`).
 */
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { CHARACTERS, type CharacterId, type PowerId } from '@/engine';
import type { MatchRunner } from '@/match/runner';
import { aimStore, useAimStore } from '@/stores/aimStore';
import { useMatchStore } from '@/stores/matchStore';
import { BlitzMeter } from '@/ui/BlitzMeter';
import { Button } from '@/ui/Button';
import { CharacterEmblem } from '@/ui/CharacterEmblem';
import { GameText } from '@/ui/GameText';
import { HexRing } from '@/ui/PowerStatus';
import { useSpotlightTarget } from '@/ui/tutorial/spotlightTargets';
import { characters, color, powerWords, space, useMotion, useScale, useStore } from '@/ui/theme';

import { meterGlow } from './chainFx';

/** The emblem beside your meter, in design units. */
const EMBLEM = 28;

function words(template: string, powerName: string): string {
  return template.replace('{power}', powerName);
}

/** Your power and its looks, or null with no character. */
function useYourPower(): {
  id: CharacterId;
  powerId: PowerId;
  look: (typeof characters)[CharacterId];
} | null {
  const id = useMatchStore((s) => s.view?.characterId ?? null);
  if (!id) return null;
  return { id, powerId: CHARACTERS[id].powerId, look: characters[id] };
}

export function FireControl({ runner, meterWidth }: { runner: MatchRunner; meterWidth: number }) {
  const scale = useScale();
  const motion = useMotion();
  const shake = useSharedValue(0);
  const blitz = useMatchStore((s) => s.mode === 'blitz');
  const value = useMatchStore((s) => s.view?.meter ?? 0);
  const max = useMatchStore((s) => s.view?.rules.meterMax ?? 0);
  const canFire = useMatchStore((s) => s.hints?.canFirePower ?? false);
  const fireBlock = useMatchStore((s) => s.hints?.fireBlock ?? null);
  const glowKey = useStore(meterGlow)[0] ?? 0;
  const sliding = useAimStore((s) => s.sliding);
  const aiming = useAimStore((s) => s.power !== null);
  const power = useYourPower();
  const shielded = useMatchStore((s) => s.view?.shielded ?? false);
  const [reason, setReason] = useState<string | null>(null);
  // Spec 0013 AC-8: the meter alone, and the whole control (emblem and meter) for Fire.
  const { setNode: meterRef, onLayout: meterLayout } = useSpotlightTarget('blitz-meter');
  const { setNode: fireRef, onLayout: fireLayout } = useSpotlightTarget('fire-power');
  const reasonTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (reasonTimer.current) clearTimeout(reasonTimer.current);
    },
    [],
  );

  // An engine rejection of your fire (a race with the turn moving on) shakes the meter, as a
  // rejected card or draw shakes its own target. Reduce Motion keeps it still.
  useEffect(
    () =>
      runner.onShake((target) => {
        if (target !== 'meter' || motion.reduced) return;
        const quick = motion.timing('instant');
        shake.set(withSequence(withTiming(-6, quick), withTiming(6, quick), withTiming(0, quick)));
      }),
    [runner, motion, shake],
  );

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shake.get() * scale }],
  }));

  if (!blitz || max <= 0) return null;

  const meter = (
    <View
      ref={meterRef}
      onLayout={meterLayout}
      collapsable={false}
      style={{ width: meterWidth * scale }}
    >
      <BlitzMeter value={value} max={max} glowKey={glowKey} testID="blitz-meter" />
    </View>
  );
  if (!power) return meter;

  const emblem = <CharacterEmblem id={power.id} size={EMBLEM} dim={!canFire} />;
  const fireLabel = words(powerWords.fire, power.look.powerName);

  const enterAim = () => {
    if (aimStore.getState().sliding || aimStore.getState().power !== null) return;
    aimStore.getState().start(power.powerId);
    AccessibilityInfo.announceForAccessibility(
      words(powerWords.prompt[power.powerId], power.look.powerName),
    );
  };

  const showReason = () => {
    if (fireBlock === null) return;
    setReason(powerWords.fireBlock[fireBlock]);
    if (reasonTimer.current) clearTimeout(reasonTimer.current);
    reasonTimer.current = setTimeout(() => setReason(null), powerWords.reasonLineMs);
  };

  const full = value >= max;
  const blocked = full && !canFire && fireBlock !== null;
  const row = (
    <View style={[styles.row, { gap: space[2] * scale }]}>
      {emblem}
      {meter}
    </View>
  );

  return (
    <Animated.View ref={fireRef} onLayout={fireLayout} collapsable={false} style={shakeStyle}>
      {/* Spec 0008 AC-15: your shield rings your meter. */}
      <HexRing active={shielded} testID="your-shield" />
      {canFire || blocked ? (
        <Pressable
          testID="fire-power"
          accessibilityRole="button"
          accessibilityLabel={blocked && fireBlock ? powerWords.fireBlock[fireBlock] : fireLabel}
          accessibilityState={{ disabled: blocked || sliding || aiming, selected: aiming }}
          accessibilityActions={canFire ? [{ name: 'fire', label: fireLabel }] : undefined}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === 'fire' && canFire) enterAim();
          }}
          // A slide in progress owns the touch: the meter cannot be tapped then (AC-12).
          disabled={sliding}
          onPress={canFire ? enterAim : showReason}
          style={({ pressed }) => ({ opacity: blocked ? 0.5 : pressed ? 0.8 : 1 })}
        >
          {row}
        </Pressable>
      ) : (
        row
      )}
      {reason !== null && (
        <View pointerEvents="none" style={[styles.reason, { top: -22 * scale }]}>
          <GameText
            variant="caption"
            color={color.ui.warn}
            numberOfLines={1}
            testID="fire-reason"
            accessibilityLiveRegion="polite"
          >
            {reason}
          </GameText>
        </View>
      )}
    </Animated.View>
  );
}

/**
 * Ends aim mode with nothing sent on pause, any change to your hand, the stage leaving
 * `choose`, the turn moving on, or the power no longer able to fire (AC-12).
 */
export function useAimGuard(): void {
  const status = useMatchStore((s) => s.status);
  const current = useMatchStore((s) => s.view?.current ?? null);
  const stage = useMatchStore((s) => s.view?.turn.stage ?? null);
  const handKey = useMatchStore((s) => s.view?.hand.join(',') ?? '');
  const canFire = useMatchStore((s) => s.hints?.canFirePower ?? false);

  useEffect(() => {
    aimStore.getState().cancel();
  }, [status, current, stage, canFire]);

  // A card leaving your hand cancels aim. Cards only arriving (a bomb blast on you) close
  // nothing (spec 0011 AC-7).
  const lastHand = useRef(handKey);
  useEffect(() => {
    const before = lastHand.current;
    lastHand.current = handKey;
    const now = new Set(handKey.split(','));
    if (before !== '' && before.split(',').some((id) => !now.has(id))) {
      aimStore.getState().cancel();
    }
  }, [handKey]);

  // A new match screen never inherits an aim or a slide from the last one.
  useEffect(() => {
    aimStore.setState({ power: null, cards: [], sliding: false });
    return () => aimStore.setState({ power: null, cards: [], sliding: false });
  }, []);
}

export function AimBar({ runner }: { runner: MatchRunner }) {
  const scale = useScale();
  const aimPower = useAimStore((s) => s.power);
  const selected = useAimStore((s) => s.cards);
  const power = useYourPower();
  if (aimPower === null || !power || power.powerId !== aimPower) return null;
  const name = power.look.powerName;

  const back = () => {
    aimStore.getState().cancel();
    AccessibilityInfo.announceForAccessibility(powerWords.cancelled);
  };

  const confirm = () => {
    const state = aimStore.getState();
    if (state.power === 'shield') {
      state.cancel();
      runner.firePower(undefined, performance.now());
    } else if (state.power === 'wildfire' && state.cards.length > 0) {
      const cards = [...state.cards];
      state.cancel();
      runner.firePower({ cards }, performance.now());
    }
  };

  const confirmLabel =
    aimPower === 'shield' ? powerWords.shieldUp : aimPower === 'wildfire' ? powerWords.burn : null;

  return (
    <View
      testID="aim-bar"
      style={[styles.bar, { gap: space[2] * scale, paddingHorizontal: space[3] * scale }]}
    >
      <GameText
        variant="label"
        color={power.look.color}
        numberOfLines={1}
        style={styles.prompt}
        testID="aim-prompt"
      >
        {words(powerWords.prompt[aimPower], name)}
      </GameText>
      <View style={[styles.row, { gap: space[2] * scale }]}>
        <View style={styles.button}>
          <Button
            variant="secondary"
            label={powerWords.back}
            testID="power-cancel"
            onPress={back}
          />
        </View>
        {confirmLabel !== null && (
          <View style={styles.button}>
            <Button
              variant="primary"
              label={confirmLabel}
              testID="power-confirm"
              disabled={aimPower === 'wildfire' && selected.length === 0}
              onPress={confirm}
            />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  reason: { position: 'absolute', right: 0, alignItems: 'flex-end', width: 240 },
  bar: { alignItems: 'center' },
  prompt: { textAlign: 'center' },
  button: { minWidth: 120 },
});
