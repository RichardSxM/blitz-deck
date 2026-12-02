// The read side: `view` (AC-14), `legalPlays` and `chainNext` (AC-18). All read only.
// Every array in a view is a fresh copy, so a caller can never mutate the match state.

import { cloneJson, topOf } from './rules/context';
import { singlePlayError } from './rules/classic';
import type { CardId, LegalPlays, MatchState, PlayerView, Seat } from './types';

/** What one seat may see. Never another seat's cards, the draw order, the RNG or others' claims. */
export function view(state: MatchState, seat: Seat): PlayerView {
  const own = state.seats[seat];
  if (!own) throw new RangeError(`view: seat ${seat} does not exist`);
  const meterMax = state.rules.meterMax;
  const isCurrent = state.current === seat;
  const slam = state.slamWindow;
  const myClaim = slam?.claims.find((c) => c.seat === seat) ?? null;
  const held = state.heldMove;

  return {
    seat,
    now: state.now,
    phase: state.phase,
    rules: { ...state.rules, twists: { ...state.rules.twists } },
    hand: [...own.hand],
    drawnCard: isCurrent ? state.turn.drawnCard : null,
    calledBlitz: own.calledBlitz,
    characterId: own.characterId,
    meter: own.meter,
    seats: state.seats.map((s) => ({
      handCount: s.hand.length,
      meter: s.meter,
      powerArmed: state.rules.twists.meter && s.characterId !== null && s.meter >= meterMax,
      calledBlitz: s.calledBlitz,
      characterId: s.characterId,
    })),
    topCard: topOf(state),
    activeColor: state.activeColor,
    drawCount: state.drawPile.length,
    discardCount: state.discard.length,
    current: state.current,
    direction: state.direction,
    turn: { stage: state.turn.stage, deadline: state.turn.deadline },
    penalty: state.penalty ? { ...state.penalty } : null,
    slamWindow: slam
      ? {
          target: slam.target,
          playedBy: slam.playedBy,
          opensAt: slam.opensAt,
          closesAt: slam.closesAt,
          myClaim: myClaim ? { ...myClaim } : null,
        }
      : null,
    heldMove: held && 'seat' in held && held.seat === seat ? cloneJson(held) : null,
    blitzDeadlines: state.blitzWindows.map((w) => ({ ...w })),
    bomb: state.bomb ? { holder: state.bomb.holder, explodesAt: state.bomb.explodesAt } : null,
    result: state.result ? state.result.map((p) => ({ ...p })) : null,
  };
}

const NOTHING: LegalPlays = {
  playable: [],
  canDraw: false,
  canKeep: false,
  canCallBlitz: false,
  slammable: null,
  canFirePower: false,
};

/** Hints for one seat, from its view. `apply` accepts exactly these single plays (AC-18). */
export function legalPlays(v: PlayerView): LegalPlays {
  if (v.phase === 'over') return { ...NOTHING, playable: [] };
  const canCallBlitz = v.hand.length === 1 && !v.calledBlitz;
  const myTurn = v.current === v.seat;
  if (!myTurn || v.turn.stage === 'awaitingSettle') {
    return { ...NOTHING, playable: [], canCallBlitz };
  }
  if (v.turn.stage === 'drawnDecision') {
    return {
      ...NOTHING,
      playable: v.drawnCard === null ? [] : [v.drawnCard],
      canKeep: true,
      canCallBlitz,
    };
  }
  const playable = v.hand.filter(
    (id) => singlePlayError(id, v.topCard, v.activeColor, v.penalty) === null,
  );
  // Slam-In (#10) fills `slammable`; the meter (#8) fills `canFirePower`.
  return { ...NOTHING, playable, canDraw: true, canCallBlitz };
}

/**
 * Cards that legally extend `chain`. With chains off only single cards exist, so an empty
 * chain gives the playable cards and anything longer gives none. #8 extends this (AC-19).
 */
export function chainNext(v: PlayerView, chain: readonly CardId[]): CardId[] {
  if (chain.length === 0) return legalPlays(v).playable;
  return [];
}
