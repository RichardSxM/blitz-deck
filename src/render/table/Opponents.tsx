/**
 * Opponents across the top (spec 0004, AC-2): a fan of `sm` card backs (at most
 * `opponent.maxBacks`, counted as cards land) above a `PlayerChip` that reads the store.
 */
import { StyleSheet, View } from 'react-native';

import { CHARACTERS, type CardId } from '@/engine';
import type { MatchRunner } from '@/match/runner';
import { Card } from '@/render/cards/Card';
import { aimStore, useAimStore } from '@/stores/aimStore';
import { useMatchStore } from '@/stores/matchStore';
import { meterGlow } from '@/ui/match/chainFx';
import { PlayerChip } from '@/ui/PlayerChip';
import { chain, characters, opponent, size, space, useScale, useStore } from '@/ui/theme';
import { useSpotlightTarget } from '@/ui/tutorial/spotlightTargets';

import { END_Z, opponentAnchors, SEAT_CHIP, TABLE, type Point } from './layout';
import type { Timeline } from './timeline';

const SM = size.card.sm;
const FAN_STEP = 8;
const FAN_ANGLE = 5;
const CHIP_WIDTH = SEAT_CHIP.width;
const CHIP_GAP = SEAT_CHIP.gap;

function Fan({ seat, count, at }: { seat: number; count: number; at: Point }) {
  const scale = useScale();
  const backs = Math.min(count, opponent.maxBacks);
  const mid = (backs - 1) / 2;
  const w = SM.width * scale;
  const h = SM.height * scale;
  return (
    <>
      {Array.from({ length: backs }, (_, i) => (
        <View
          key={i}
          pointerEvents="none"
          style={[
            styles.abs,
            {
              left: (at.x + (i - mid) * FAN_STEP) * scale - w / 2,
              top: at.y * scale - h / 2,
              transform: [{ rotateZ: `${(i - mid) * FAN_ANGLE}deg` }],
            },
          ]}
        >
          <Card
            cardId={0}
            faceUp={false}
            size="sm"
            state="rest"
            testID={`opponent-${seat}-back-${i}`}
          />
        </View>
      ))}
    </>
  );
}

/** Dev peek (AC-15): the bot's hand face up in a small strip under its chip. */
const PEEK = { scale: 0.6, step: 11, gap: 6 } as const;

function PeekStrip({
  seat,
  at,
  cards,
  below,
}: {
  seat: number;
  at: Point;
  cards: readonly CardId[];
  /** Extra chip height to clear (the Blitz pip row). */
  below: number;
}) {
  const scale = useScale();
  const w = SM.width * PEEK.scale;
  const h = SM.height * PEEK.scale;
  const span = w + PEEK.step * Math.max(0, cards.length - 1);
  const left = Math.min(TABLE.width - span - 4, Math.max(4, at.x - span / 2));
  const top = at.y + SM.height / 2 + CHIP_GAP + 36 + below + PEEK.gap;
  return (
    <View
      pointerEvents="none"
      testID={`peek-${seat}`}
      accessible
      accessibilityLabel={`${cards.length} cards, shown for testing`}
      style={[
        styles.abs,
        { left: left * scale, top: top * scale, width: span * scale, height: h * scale },
      ]}
    >
      {cards.map((id, i) => (
        <View
          key={id}
          style={[
            styles.abs,
            {
              left: (i * PEEK.step + w / 2 - SM.width / 2) * scale,
              top: (h / 2 - SM.height / 2) * scale,
              transform: [{ scale: PEEK.scale }],
            },
          ]}
        >
          <Card cardId={id} faceUp size="sm" state="rest" testID={`peek-${seat}-${id}`} />
        </View>
      ))}
    </View>
  );
}

function Seat({
  seat,
  at,
  shownCount,
  runner,
}: {
  seat: number;
  at: Point;
  shownCount: number;
  runner: MatchRunner;
}) {
  const scale = useScale();
  // Spec 0013 AC-8: the chip is also its shot clock's spotlight (the ring hugs it).
  const { setNode: spotRef, onLayout: spotLayout } = useSpotlightTarget([
    `rival-chip:${seat}`,
    `shot-clock:${seat}`,
  ]);
  const name = useMatchStore((s) => s.seatMeta[seat]?.name ?? `Seat ${seat}`);
  const tag = useMatchStore((s) => s.seatMeta[seat]?.tag ?? undefined);
  const count = useMatchStore((s) => s.view?.seats[seat]?.handCount ?? 0);
  const active = useMatchStore((s) => s.view?.current === seat && s.status !== 'over');
  const alert = useMatchStore(
    (s) => s.status !== 'over' && s.view?.current === seat && s.view.penalty !== null,
  );
  const winner = useMatchStore(
    (s) =>
      s.status === 'over' &&
      (s.result?.rows.some((r) => r.seat === seat && r.place === 1) ?? false),
  );
  // Above the loss dim only while the match end shows, never above the result panel.
  const lifted = useMatchStore((s) => winner && s.overlay !== 'result');
  const peek = useMatchStore((s) => s.peek?.[seat] ?? null);
  // Blitz only (spec 0007, AC-13): the public meter, read from your view.
  const blitz = useMatchStore((s) => s.mode === 'blitz');
  const meter = useMatchStore((s) => s.view?.seats[seat]?.meter ?? 0);
  const meterMax = useMatchStore((s) => s.view?.rules.meterMax ?? 0);
  const glowKey = useStore(meterGlow)[seat] ?? 0;
  // Spec 0008: the seat's character and statuses, and whether aim mode can hit it.
  const characterId = useMatchStore((s) => s.view?.seats[seat]?.characterId ?? null);
  const frozen = useMatchStore((s) => s.view?.seats[seat]?.frozen ?? false);
  const shielded = useMatchStore((s) => s.view?.seats[seat]?.shielded ?? false);
  // Spec 0011 AC-10: the lit bomb sits on its holder's chip.
  const bomb = useMatchStore((s) =>
    s.status !== 'over' && s.view?.bomb?.holder === seat ? s.view.bomb : null,
  );
  const yourCharacter = useMatchStore((s) => s.view?.characterId ?? null);
  const isTarget = useMatchStore((s) => s.hints?.powerTargets.includes(seat) ?? false);
  const aimPower = useAimStore((s) => s.power);
  const look = yourCharacter ? characters[yourCharacter] : null;
  const aiming = (aimPower === 'freeze' || aimPower === 'steal') && look !== null;
  const aim = aiming
    ? { target: isTarget, color: look.color, powerName: look.powerName }
    : undefined;
  const onTarget = () => {
    if (!yourCharacter || aimStore.getState().power !== CHARACTERS[yourCharacter].powerId) return;
    aimStore.getState().cancel();
    runner.firePower({ target: seat }, performance.now());
  };
  return (
    <>
      <Fan seat={seat} count={shownCount} at={at} />
      <View
        style={[
          styles.abs,
          styles.chip,
          {
            left: (at.x - CHIP_WIDTH / 2) * scale,
            top: (at.y + SM.height / 2 + CHIP_GAP) * scale,
            width: CHIP_WIDTH * scale,
            zIndex: lifted ? END_Z.winner : undefined,
          },
        ]}
      >
        {/* The chip aligns itself to the start; this wrapper centers it under the fan. */}
        <View style={styles.chipInner}>
          <View ref={spotRef} onLayout={spotLayout} collapsable={false}>
            <PlayerChip
              name={name}
              tag={tag}
              cardCount={count}
              active={active}
              alert={alert}
              winner={winner}
              meter={blitz ? meter : undefined}
              meterMax={blitz ? meterMax : undefined}
              meterGlowKey={glowKey}
              characterId={blitz ? characterId : null}
              frozen={frozen}
              shielded={shielded}
              clock={active}
              bomb={bomb}
              aim={aim}
              onTarget={aim?.target ? onTarget : undefined}
              testID={`opponent-chip-${seat}`}
              infoTestID={`rival-info-${seat}`}
            />
          </View>
        </View>
      </View>
      {peek && (
        <PeekStrip seat={seat} at={at} cards={peek} below={blitz ? chain.pip + space[0] * 2 : 0} />
      )}
    </>
  );
}

export function Opponents({ runner, timeline }: { runner: MatchRunner; timeline: Timeline }) {
  const seats = useMatchStore((s) => s.seatMeta.length);
  const { shown } = useStore(timeline.store);
  if (seats < 2) return null;
  const anchors = opponentAnchors(seats);
  return (
    <>
      {anchors.slice(1).map((at, i) => (
        <Seat
          key={i + 1}
          seat={i + 1}
          at={at}
          shownCount={shown.counts[i + 1] ?? 0}
          runner={runner}
        />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  chip: { alignItems: 'center' },
  chipInner: { maxWidth: '100%' },
});
