/**
 * `PlayerChip` (AC-7): name, card count and whose turn it is. A bot's chip also shows its
 * style tag ("Aggro", "Careful", "Chaos") under the name (spec 0005, AC-3). The active player gets a thicker
 * outline, a glow and a turn marker, so the turn never reads by color alone. The name scales
 * (one line, tail ellipsis); the count stays fixed size in Inter tabular figures.
 *
 * On the match table (spec 0004) it also shows two moments: `alert` pulses a warn ring while a
 * penalty stack is aimed at this seat (AC-8), and `winner` glows it with a trophy when the match
 * ends (AC-13). Both carry a second cue beyond color (the pulse, the trophy).
 *
 * In Blitz (spec 0007, AC-13) a rival's chip adds a strip of meter pips under the name, and its
 * label adds the meter ("Volt, Aggro, 5 cards, meter 3 of 5, their turn").
 *
 * With characters (spec 0008 AC-12, AC-15, AC-16) it shows the seat's emblem, plain frozen and
 * shielded markers, and adds the character, power and statuses to its label ("Volt, Aggro,
 * Frostbyte, Freeze, 5 cards, meter 3 of 5, shielded, their turn"). In aim mode a valid target
 * glows and becomes a button (tap or the "Target with {power}" action); the rest dim.
 *
 * Shot Clock (spec 0010 AC-9): with `clock` set, a ring just outside the chip drains while this
 * seat's turn deadline runs (hidden while it is null). The stack alert ring sits one step past it,
 * so both can show at once.
 *
 * Hot Potato Bomb (spec 0011 AC-10): with `bomb` set, the bomb token sits above the chip's top
 * right corner, clear of every ring and mark, and the label adds "holding the bomb".
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import type { CharacterId } from '@/engine';
import { CharacterEmblem } from '@/ui/CharacterEmblem';
import { GameText } from '@/ui/GameText';
import { Icon } from '@/ui/Icon';
import { BombToken, type ChipBomb } from '@/ui/match/BombToken';
import { CLOCK_RING_REACH, ClockRing } from '@/ui/match/ShotClock';
import { HexRing, IceCrust } from '@/ui/PowerStatus';
import {
  chain,
  characters,
  color,
  names,
  powerFx,
  powerWords,
  radius,
  space,
  useMotion,
  useScale,
} from '@/ui/theme';

const ACTIVE = color.card.b.base;
const ALERT = color.ui.warn;
const WINNER = color.ui.success;
/** Lit pips match your Blitz Meter's lit cells. */
const PIP = color.card.a.base;

export function chipLabel(
  name: string,
  cardCount: number,
  active: boolean,
  extra: {
    winner?: boolean;
    tag?: string;
    meter?: { value: number; max: number };
    characterId?: CharacterId | null;
    frozen?: boolean;
    shielded?: boolean;
    bomb?: boolean;
  } = {},
): string {
  const cards = `${cardCount} ${cardCount === 1 ? 'card' : 'cards'}`;
  const parts = extra.tag ? [name, extra.tag] : [name];
  if (extra.characterId) {
    const look = characters[extra.characterId];
    parts.push(look.name, look.powerName);
  }
  parts.push(cards);
  if (extra.meter) parts.push(`meter ${extra.meter.value} of ${extra.meter.max}`);
  if (extra.frozen) parts.push('frozen');
  if (extra.shielded) parts.push('shielded');
  if (extra.bomb) parts.push(names.bomb.holding);
  if (active) parts.push('their turn');
  if (extra.winner) parts.push('winner');
  return parts.join(', ');
}

/** The warn ring that pulses around a chip a penalty stack is aimed at. */
function AlertRing() {
  const scale = useScale();
  const motion = useMotion();
  const level = useSharedValue(1);

  useEffect(() => {
    if (motion.reduced) {
      level.set(1);
      return;
    }
    const slow = motion.timing('slow');
    level.set(0.35);
    level.set(withRepeat(withSequence(withTiming(1, slow), withTiming(0.35, slow)), -1));
    return () => cancelAnimation(level);
  }, [motion, level]);

  const style = useAnimatedStyle(() => ({ opacity: level.get() }));
  // Past the clock ring (spec 0010 AC-9), so both show at once.
  const pad = (CLOCK_RING_REACH + 4) * scale;
  return (
    <Animated.View
      pointerEvents="none"
      testID="chip-alert-ring"
      style={[
        styles.ring,
        {
          top: -pad,
          bottom: -pad,
          left: -pad,
          right: -pad,
          borderRadius: radius.chip,
          borderWidth: 2 * scale,
          borderColor: ALERT,
          boxShadow: `0px 0px ${12 * scale}px ${ALERT}`,
        },
        style,
      ]}
    />
  );
}

/**
 * A rival's Blitz Meter in small (spec 0007, AC-13): `max` pips, lit ones filled Magenta and the
 * rest hollow, so the fill reads by shape as well as color. The strip glows while full (pulsing,
 * not under Reduce Motion), and each `glowKey` change plays one beat of that pulse.
 */
function MeterPips({
  value,
  max,
  glowKey,
  testID,
}: {
  value: number;
  max: number;
  glowKey: number;
  testID: string;
}) {
  const scale = useScale();
  const motion = useMotion();
  const steps = Math.max(1, Math.floor(max));
  const now = Math.min(steps, Math.max(0, Math.round(value)));
  const full = now === steps;
  const glow = useSharedValue(full ? 1 : 0);
  const seenKey = useRef(glowKey);

  useEffect(() => {
    const slow = motion.timing('slow');
    const beat = glowKey !== seenKey.current;
    seenKey.current = glowKey;
    if (full && !motion.reduced) {
      glow.set(withRepeat(withSequence(withTiming(1, slow), withTiming(0.5, slow)), -1));
    } else if (beat) {
      glow.set(withSequence(withTiming(1, slow), withTiming(full ? 1 : 0, slow)));
    } else {
      glow.set(withTiming(full ? 1 : 0, motion.timing('base')));
    }
    return () => cancelAnimation(glow);
  }, [full, glowKey, motion, glow]);

  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.get() }));
  const pip = chain.pip * scale;
  return (
    <View testID={testID} style={[styles.pips, { gap: chain.pipGap * scale }]}>
      {Array.from({ length: steps }, (_, i) => {
        const on = i < now;
        return (
          <View
            key={i}
            testID={on ? `${testID}-lit` : `${testID}-off`}
            style={{
              width: pip,
              height: pip,
              borderRadius: pip / 2,
              borderWidth: 1,
              borderColor: on ? PIP : color.ui.surfaceEdge,
              backgroundColor: on ? PIP : 'transparent',
            }}
          >
            {on && (
              <Animated.View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  { borderRadius: pip / 2, boxShadow: `0px 0px ${6 * scale}px ${PIP}` },
                  glowStyle,
                ]}
              />
            )}
          </View>
        );
      })}
    </View>
  );
}

export function PlayerChip({
  name,
  cardCount,
  active,
  alert = false,
  winner = false,
  tag,
  meter,
  meterMax,
  meterGlowKey = 0,
  characterId = null,
  frozen = false,
  shielded = false,
  statusOnChip = true,
  clock = false,
  bomb = null,
  infoTestID,
  aim,
  onTarget,
  testID,
}: {
  name: string;
  /** A bot's style tag, shown under the name. */
  tag?: string;
  cardCount: number;
  active: boolean;
  /** A penalty stack is aimed at this seat. */
  alert?: boolean;
  /** This seat won (or shares first place). */
  winner?: boolean;
  /** Blitz only (spec 0007, AC-13): the seat's meter and the match's `meterMax`. */
  meter?: number;
  meterMax?: number;
  /** Changes when this seat's chain lands, for one beat of the pips' glow. */
  meterGlowKey?: number;
  /** Spec 0008: the seat's character (Blitz), or null for none. */
  characterId?: CharacterId | null;
  frozen?: boolean;
  shielded?: boolean;
  /** Draw the ice and the ring on the chip. Your own chip leaves them to your hand and meter. */
  statusOnChip?: boolean;
  /** Spec 0010 AC-9: this seat is current, so the turn clock ring shows while its deadline runs. */
  clock?: boolean;
  /** Spec 0011 AC-10: this seat holds the lit bomb. Independent of `statusOnChip` and `clock`. */
  bomb?: ChipBomb | null;
  /** Spec 0008 AC-16: a rival with a character opens this info card on a long press. */
  infoTestID?: string;
  /** Aim mode is on: whether this chip is a valid target, and the power's color and name. */
  aim?: { target: boolean; color: string; powerName: string };
  /** Fires at this seat. Used only while `aim.target` is true. */
  onTarget?: () => void;
  testID: string;
}) {
  const scale = useScale();
  const targetable = aim?.target === true && onTarget !== undefined;
  const edge = targetable
    ? (aim?.color ?? ACTIVE)
    : winner
      ? WINNER
      : active
        ? ACTIVE
        : color.ui.surfaceEdge;
  const lit = winner || active || targetable;
  const showMeter = meter !== undefined && meterMax !== undefined && meterMax > 0;
  const meterInfo = showMeter ? { value: meter, max: meterMax } : undefined;
  const label = chipLabel(name, cardCount, active, {
    winner,
    tag,
    meter: meterInfo,
    characterId,
    frozen,
    shielded,
    bomb: bomb !== null,
  });
  const seatId = /(\d+)$/.exec(testID)?.[1] ?? testID;
  const chipStyle = {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    alignSelf: 'flex-start' as const,
    maxWidth: '100%' as const,
    gap: space[2] * scale,
    minHeight: 36 * scale,
    paddingHorizontal: space[3] * scale,
    paddingVertical: tag || showMeter ? space[0] * scale : 0,
    borderRadius: radius.chip,
    backgroundColor: color.ui.surface,
    borderWidth: (lit ? 2 : 1) * scale,
    borderColor: edge,
    boxShadow: lit ? `0px 0px ${(winner ? 18 : 10) * scale}px ${edge}` : undefined,
    // Aim mode dims every chip that is not a valid target (spec 0008 AC-12).
    opacity: aim && !targetable ? 0.4 : 1,
  };

  const content = (
    <>
      {clock && <ClockRing testID={`clock-ring-${seatId}`} />}
      {alert && <AlertRing />}
      {bomb && <BombToken bomb={bomb} seat={seatId} />}
      {/* Spec 0008 AC-15: drawn on the chip unless the seat shows them elsewhere (you). */}
      {statusOnChip && <IceCrust active={frozen} testID={`${testID}-frozen`} />}
      {statusOnChip && <HexRing active={shielded} testID={`${testID}-shielded`} />}
      {winner && <Icon name="Trophy" size={16} weight="fill" color={WINNER} />}
      {active && !winner && (
        <Svg width={8 * scale} height={10 * scale} viewBox="0 0 8 10">
          <Path d="M0 0 L8 5 L0 10 Z" fill={ACTIVE} />
        </Svg>
      )}
      {characterId && <CharacterEmblem id={characterId} size={20} testID={`${testID}-emblem`} />}
      <View style={{ flexShrink: 1 }}>
        <GameText variant="label" numberOfLines={1} ellipsizeMode="tail">
          {name}
        </GameText>
        {tag ? (
          <GameText
            variant="caption"
            color={color.ui.inkDim}
            numberOfLines={1}
            ellipsizeMode="tail"
            testID={`${testID}-tag`}
          >
            {tag}
          </GameText>
        ) : null}
        {meterInfo ? (
          <MeterPips
            value={meterInfo.value}
            max={meterInfo.max}
            glowKey={meterGlowKey}
            testID={`${testID}-pips`}
          />
        ) : null}
      </View>
      <View
        style={{
          minWidth: 24 * scale,
          paddingHorizontal: space[1] * scale,
          borderRadius: radius.chip,
          backgroundColor: color.ui.cardBody,
          alignItems: 'center',
        }}
      >
        <GameText variant="label" family="ui" fixed tabular color={lit ? edge : color.ui.ink}>
          {cardCount}
        </GameText>
      </View>
    </>
  );

  if (targetable && aim) {
    return (
      <TargetChip label={label} aim={aim} onTarget={onTarget} style={chipStyle} testID={testID}>
        {content}
      </TargetChip>
    );
  }

  if (characterId && infoTestID) {
    return (
      <InfoChip
        name={name}
        characterId={characterId}
        label={label}
        active={active}
        style={chipStyle}
        testID={testID}
        infoTestID={infoTestID}
      >
        {content}
      </InfoChip>
    );
  }

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      style={chipStyle}
    >
      {content}
    </View>
  );
}

type ChipStyle = StyleProp<ViewStyle>;

function TargetChip({
  label,
  aim,
  onTarget,
  style,
  testID,
  children,
}: {
  label: string;
  aim: { powerName: string };
  onTarget?: () => void;
  style: ChipStyle;
  testID: string;
  children: ReactNode;
}) {
  const action = powerWords.target.replace('{power}', aim.powerName);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={action}
      accessibilityActions={[{ name: 'target', label: action }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'target') onTarget?.();
      }}
      onPress={onTarget}
      style={style}
    >
      {children}
    </Pressable>
  );
}

/**
 * A rival chip with a character (AC-16): a long press (`powerFx.infoHoldMs`) opens its info
 * card, which closes on release or after `powerFx.infoMs`. Screen readers get the same facts
 * in the chip's label, so the card itself is hidden from them.
 */
function InfoChip({
  name,
  characterId,
  label,
  active,
  style,
  testID,
  infoTestID,
  children,
}: {
  name: string;
  characterId: CharacterId;
  label: string;
  active: boolean;
  style: ChipStyle;
  testID: string;
  infoTestID: string;
  children: ReactNode;
}) {
  const scale = useScale();
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const look = characters[characterId];

  const close = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setOpen(false);
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return (
    <Pressable
      testID={testID}
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      delayLongPress={powerFx.infoHoldMs}
      onLongPress={() => {
        setOpen(true);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(close, powerFx.infoMs);
      }}
      onPressOut={close}
      style={style}
    >
      {children}
      {open && (
        <View
          pointerEvents="none"
          testID={infoTestID}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.info,
            {
              top: '100%',
              marginTop: space[2] * scale,
              width: 200 * scale,
              padding: space[3] * scale,
              gap: space[1] * scale,
              borderRadius: radius.panel,
              borderColor: look.color,
              borderWidth: 1.5 * scale,
              backgroundColor: color.ui.surface,
              boxShadow: `0px 0px ${12 * scale}px ${look.color}`,
            },
          ]}
        >
          <View style={[styles.infoHead, { gap: space[2] * scale }]}>
            <CharacterEmblem id={characterId} size={24} />
            <View style={{ flexShrink: 1 }}>
              <GameText variant="label" numberOfLines={1}>
                {name}
              </GameText>
              <GameText variant="caption" color={look.color} numberOfLines={1}>
                {`${look.name}, ${look.powerName}`}
              </GameText>
            </View>
          </View>
          <GameText variant="caption" color={color.ui.inkDim} numberOfLines={2}>
            {look.powerText}
          </GameText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute' },
  info: { position: 'absolute', left: 0, zIndex: 10 },
  infoHead: { flexDirection: 'row', alignItems: 'center' },
  pips: { flexDirection: 'row', alignItems: 'center', paddingVertical: space[0] },
});
