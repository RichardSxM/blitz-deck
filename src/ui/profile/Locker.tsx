/**
 * The locker (spec 0015 AC-12). A mini table shows the previewed table with a fan of the
 * previewed back and one face card. Below it, two rows: card backs and tables. Tapping an owned
 * tile previews it (one preview slot per row); **Equip** saves both slots and is disabled while
 * both match what is already equipped. A locked tile is dimmed, shows a lock and "Level N",
 * reports disabled and ignores taps. Owned items still in `fresh` show NEW.
 */
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import {
  CARD_BACK_IDS,
  TABLE_THEME_IDS,
  unlockLevel,
  type CardBackId,
  type TableThemeId,
  type UnlockId,
} from '@/match/progression';
import { CardBack } from '@/render/cards/CardBack';
import { Card } from '@/render/cards/Card';
import { TableBackground } from '@/render/effects/TableBackground';
import { useProfile } from '@/stores/profileStore';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { Icon } from '@/ui/Icon';
import { fill } from '@/ui/progress/words';
import {
  color,
  composeTheme,
  lookNames,
  looks,
  progressWords,
  radius,
  size,
  space,
  ThemeProvider,
  useScale,
  type TableLook,
} from '@/ui/theme';

const W = progressWords;
const P = progressWords.profile;

/** The mini table's height, in design units. */
const MINI_HEIGHT = 176;
/** The fan: three backs this far apart, turned this much. */
const FAN_STEP = 20;
const FAN_ANGLES = [-14, 0, 14] as const;
/** The face card beside the fan: the Home hero's first card. */
const FACE_CARD = 12;

type Slot = 'cardBack' | 'table';

function MiniTable({ back, table }: { back: CardBackId; table: TableThemeId }) {
  const scale = useScale();
  const [width, setWidth] = useState(0);
  const height = MINI_HEIGHT * scale;
  const card = size.card.md;
  const cardW = card.width * scale;
  const cardH = card.height * scale;
  const top = (height - cardH) / 2;
  const fanCenter = width * 0.4;
  const label = fill(P.preview, {
    back: lookNames.cardBack[back],
    table: lookNames.table[table],
  });

  return (
    <View
      testID="locker-preview"
      accessible
      accessibilityLabel={label}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      style={[
        styles.mini,
        {
          height,
          borderRadius: radius.panel * scale,
          borderColor: color.ui.surfaceEdge,
        },
      ]}
    >
      {width > 0 && (
        <ThemeProvider theme={composeTheme(back, table)}>
          <TableBackground
            theme={composeTheme(back, table)}
            gridShimmer={false}
            width={width}
            height={height}
          />
          {FAN_ANGLES.map((angle, i) => (
            <Card
              key={angle}
              cardId={0}
              faceUp={false}
              size="md"
              state="rest"
              testID={`locker-preview-back-${i}`}
              style={[
                styles.abs,
                {
                  left: fanCenter - cardW / 2 + (i - 1) * FAN_STEP * scale,
                  top: top + (i === 1 ? 0 : 4 * scale),
                  transform: [{ rotate: `${angle}deg` }],
                },
              ]}
            />
          ))}
          <Card
            cardId={FACE_CARD}
            faceUp
            size="md"
            state="rest"
            testID="locker-preview-face"
            style={[styles.abs, { left: width * 0.7 - cardW / 2, top }]}
          />
        </ThemeProvider>
      )}
    </View>
  );
}

/** A tile's small picture: the back itself, or the table's art (Neon Grid draws its colors). */
function Swatch({ slot, id }: { slot: Slot; id: CardBackId | TableThemeId }) {
  const scale = useScale();
  const w = size.card.sm.width * scale;
  const h = size.card.sm.height * scale;
  const corner = radius.card.sm * scale;
  if (slot === 'cardBack') {
    return (
      <View style={{ width: w, height: h, borderRadius: corner, overflow: 'hidden' }}>
        <ThemeProvider theme={composeTheme(id as CardBackId, 'neonGrid')}>
          <CardBack size="sm" />
        </ThemeProvider>
      </View>
    );
  }
  const look: TableLook = looks.table[id as TableThemeId];
  if (look.image !== undefined) {
    return (
      <Image
        source={look.image}
        style={{ width: w, height: h, borderRadius: corner, backgroundColor: look.bg }}
        contentFit="cover"
        transition={0}
        accessible={false}
      />
    );
  }
  return (
    <View
      style={[
        styles.center,
        {
          width: w,
          height: h,
          borderRadius: corner,
          backgroundColor: look.bg,
          borderColor: look.grid,
          borderWidth: 1,
          overflow: 'hidden',
        },
      ]}
    >
      <View
        style={{ width: w * 0.9, height: w * 0.9, borderRadius: w, backgroundColor: look.bgCenter }}
      />
    </View>
  );
}

function Tile({
  slot,
  id,
  owned,
  fresh,
  previewed,
  equipped,
  onPick,
}: {
  slot: Slot;
  id: CardBackId | TableThemeId;
  owned: readonly UnlockId[];
  fresh: readonly UnlockId[];
  previewed: boolean;
  equipped: boolean;
  onPick: () => void;
}) {
  const scale = useScale();
  const unlock = `${slot}:${id}` as UnlockId;
  const locked = owned.includes(unlock) ? null : unlockLevel(unlock);
  const isNew = locked === null && fresh.includes(unlock);
  const name =
    slot === 'cardBack'
      ? lookNames.cardBack[id as CardBackId]
      : lookNames.table[id as TableThemeId];
  const lockedText = locked === null ? null : fill(W.locked, { l: locked });
  const label = [
    name,
    W.kinds[slot],
    equipped ? W.equipped : null,
    previewed && !equipped ? P.previewing : null,
    lockedText,
    isNew ? W.fresh : null,
  ]
    .filter((part) => part !== null)
    .join(', ');

  return (
    <Pressable
      testID={`locker-${id}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: previewed, disabled: locked !== null }}
      disabled={locked !== null}
      onPress={onPick}
      style={({ pressed }) => [
        styles.tile,
        {
          minHeight: size.hit.min * scale,
          gap: space[1] * scale,
          padding: space[2] * scale,
          borderRadius: radius.button * scale,
          borderWidth: (previewed ? 2.5 : 1) * scale,
          borderColor: previewed ? color.card.b.base : color.ui.surfaceEdge,
          opacity: locked !== null ? 0.45 : pressed ? 0.7 : 1,
        },
      ]}
    >
      <Swatch slot={slot} id={id} />
      <GameText variant="caption" align="center" numberOfLines={2}>
        {name}
      </GameText>
      {lockedText !== null ? (
        <View style={[styles.row, { gap: space[0] * scale }]} testID={`locker-${id}-locked`}>
          <Icon name="Lock" size={12} color={color.ui.inkDim} />
          <GameText variant="caption" color={color.ui.inkDim}>
            {lockedText}
          </GameText>
        </View>
      ) : equipped ? (
        <GameText variant="caption" color={color.ui.success} testID={`locker-${id}-equipped`}>
          {W.equipped}
        </GameText>
      ) : null}
      {isNew && (
        <View style={styles.newBadge}>
          <Badge label={W.fresh} tone="warn" testID={`locker-${id}-new`} />
        </View>
      )}
    </Pressable>
  );
}

export function Locker() {
  const scale = useScale();
  const owned = useProfile((s) => s.owned);
  const fresh = useProfile((s) => s.fresh);
  const equipped = useProfile((s) => s.equipped);
  const equipLook = useProfile((s) => s.equipLook);
  const [back, setBack] = useState<CardBackId>(equipped.cardBack);
  const [table, setTable] = useState<TableThemeId>(equipped.table);
  // When the equipped look changes under the screen (an unlock card's Equip, a dev level step),
  // the preview follows it, so the mini table never disagrees with "Equipped".
  const [seeded, setSeeded] = useState(equipped);
  if (seeded !== equipped) {
    setSeeded(equipped);
    setBack(equipped.cardBack);
    setTable(equipped.table);
  }
  const unchanged = back === equipped.cardBack && table === equipped.table;

  const row = (slot: Slot) => {
    const ids = slot === 'cardBack' ? CARD_BACK_IDS : TABLE_THEME_IDS;
    return (
      <View style={{ gap: space[2] * scale }} testID={`locker-row-${slot}`}>
        <GameText variant="label" accessibilityRole="header" style={styles.subhead}>
          {P.lockerRows[slot]}
        </GameText>
        <View style={[styles.row, { gap: space[2] * scale }]}>
          {ids.map((id) => (
            <Tile
              key={id}
              slot={slot}
              id={id}
              owned={owned}
              fresh={fresh}
              previewed={slot === 'cardBack' ? id === back : id === table}
              equipped={equipped[slot] === id}
              onPick={() =>
                slot === 'cardBack' ? setBack(id as CardBackId) : setTable(id as TableThemeId)
              }
            />
          ))}
        </View>
      </View>
    );
  };

  return (
    <View style={{ gap: space[4] * scale }} testID="profile-locker">
      <MiniTable back={back} table={table} />
      {row('cardBack')}
      {row('table')}
      <Button
        variant="primary"
        label={unchanged ? W.equipped : W.equip}
        disabled={unchanged}
        testID="locker-equip"
        onPress={() => equipLook({ cardBack: back, table })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  abs: { position: 'absolute' },
  mini: { overflow: 'hidden', borderWidth: 1 },
  tile: { flex: 1, alignItems: 'center' },
  newBadge: { position: 'absolute', top: -8, right: -6 },
  subhead: { textTransform: 'uppercase', letterSpacing: 2 },
});
