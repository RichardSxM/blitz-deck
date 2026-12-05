// The read side: `view` (AC-14), `legalPlays` and `chainNext` (AC-18). All read only.
// Every array in a view is a fresh copy, so a caller can never mutate the match state.

import { CHARACTERS } from './characters';
import { isChainShape } from './rules/chains';
import { cloneJson, topOf } from './rules/context';
import { singlePlayError } from './rules/classic';
import { inputFromView, POWERS, powerHints } from './rules/powers';
import { slammableOf } from './rules/slam';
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
    frozen: own.frozen,
    shielded: own.shield > 0,
    seats: state.seats.map((s) => ({
      handCount: s.hand.length,
      meter: s.meter,
      powerArmed: state.rules.twists.meter && s.characterId !== null && s.meter >= meterMax,
      calledBlitz: s.calledBlitz,
      characterId: s.characterId,
      frozen: s.frozen,
      shielded: s.shield > 0,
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
    bomb: state.bomb
      ? {
          holder: state.bomb.holder,
          fuseMs: state.bomb.fuseMs,
          explodesAt: state.bomb.explodesAt,
        }
      : null,
    result: state.result ? state.result.map((p) => ({ ...p })) : null,
  };
}

/** Fresh every call, so no caller shares an array with another. */
const nothing = (): LegalPlays => ({
  playable: [],
  canDraw: false,
  canKeep: false,
  canCallBlitz: false,
  slammable: null,
  canFirePower: false,
  powerTargets: [],
  powerCards: [],
  fireBlock: null,
});

/** Hints for one seat, from its view. `apply` accepts exactly these single plays (AC-18). */
export function legalPlays(v: PlayerView): LegalPlays {
  if (v.phase === 'over') return nothing();
  const canCallBlitz = v.hand.length === 1 && !v.calledBlitz;
  // Slam-In (spec 0009 AC-2): the twin while the window is open, for any seat but the player.
  const slammable = slammableOf(v);
  const myTurn = v.current === v.seat;
  // A move already held for the window (AC-23) is this turn's move: nothing more to play.
  if (!myTurn || v.turn.stage === 'awaitingSettle' || v.heldMove !== null) {
    return { ...nothing(), canCallBlitz, slammable };
  }
  if (v.turn.stage === 'drawnDecision') {
    return {
      ...nothing(),
      playable: v.drawnCard === null ? [] : [v.drawnCard],
      canKeep: true,
      canCallBlitz,
      slammable,
    };
  }
  const playable = v.hand.filter(
    (id) => singlePlayError(id, v.topCard, v.activeColor, v.penalty) === null,
  );
  const legal: LegalPlays = { ...nothing(), playable, canDraw: true, canCallBlitz, slammable };
  // Powers (spec 0008 AC-2): a full meter with a character fires on your own choosing turn,
  // when the power has something to act on; else `fireBlock` says why not.
  if (v.rules.twists.meter && v.characterId !== null && v.meter >= v.rules.meterMax) {
    const hints = powerHints(POWERS[CHARACTERS[v.characterId].powerId], inputFromView(v));
    legal.canFirePower = hints.canFire;
    legal.powerTargets = hints.powerTargets;
    legal.powerCards = hints.powerCards;
    legal.fireBlock = hints.fireBlock;
  }
  return legal;
}

/**
 * Cards that legally extend `chain`, in hand order. An empty chain gives the playable cards
 * (singles). With chains on (AC-19), a chain that starts with a playable card in stage
 * `choose` extends by any other hand card that keeps it a run or a set; anything else gives
 * none (so a drawn card always plays alone). `apply` accepts exactly these chains (AC-18).
 */
export function chainNext(v: PlayerView, chain: readonly CardId[]): CardId[] {
  const playable = legalPlays(v).playable;
  if (chain.length === 0) return playable;
  if (!v.rules.twists.chains || v.turn.stage !== 'choose') return [];
  if (!playable.includes(chain[0] as CardId)) return [];
  if (new Set(chain).size !== chain.length || chain.some((id) => !v.hand.includes(id))) return [];
  if (chain.length > 1 && !isChainShape(chain)) return [];
  return v.hand.filter((id) => !chain.includes(id) && isChainShape([...chain, id]));
}
