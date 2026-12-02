// Test fixtures: card id helpers and hand crafted match states.

import { apply } from '../../apply';
import { CARD_COUNT, CLASSIC_DECK_SIZE } from '../../cards';
import { createMatch } from '../../create';
import { resolveRules } from '../../ruleset';
import type {
  ActionFace,
  ApplyResult,
  CardId,
  Color,
  EngineEvent,
  ErrorCode,
  MatchState,
  Move,
  RulesOverrides,
  TurnStage,
} from '../../types';

const COLOR_INDEX: Record<Color, number> = { a: 0, b: 1, c: 2, d: 3 };
const ACTION_INDEX: Record<ActionFace, number> = { skip: 0, reverse: 1, draw2: 2 };

/** A number card id. */
export const num = (color: Color, face: number, copy = 0): CardId =>
  COLOR_INDEX[color] * 18 + (face - 1) * 2 + copy;
/** A colored action card id. */
export const act = (color: Color, face: ActionFace, copy = 0): CardId =>
  72 + COLOR_INDEX[color] * 6 + ACTION_INDEX[face] * 2 + copy;
export const wild = (i = 0): CardId => 96 + i;
export const wild4 = (i = 0): CardId => 100 + i;

export interface CraftOptions {
  hands: CardId[][];
  /** Bottom first, top last. */
  discard: CardId[];
  /** Bottom first, top last. Defaults to every other classic card, in id order. */
  drawPile?: CardId[];
  activeColor?: Color;
  current?: number;
  direction?: 1 | -1;
  penalty?: number;
  stage?: TurnStage;
  drawnCard?: CardId | null;
  now?: number;
  turnCount?: number;
  rules?: RulesOverrides;
  seed?: number;
}

/** A classic match state with exactly the piles given, in stage `choose` unless told otherwise. */
export function craft(o: CraftOptions): MatchState {
  const rules = resolveRules('classic', { seats: o.hands.length as 2 | 3 | 4, ...o.rules });
  const { state } = createMatch({ seed: o.seed ?? 1, rules });
  const used = new Set([...o.hands.flat(), ...o.discard]);
  const deckSize = rules.twists.bomb ? CARD_COUNT : CLASSIC_DECK_SIZE;
  const rest = Array.from({ length: deckSize }, (_, id) => id).filter((id) => !used.has(id));
  state.seats.forEach((seat, i) => {
    seat.hand = [...(o.hands[i] ?? [])];
  });
  state.discard = [...o.discard];
  state.drawPile = o.drawPile ? [...o.drawPile] : rest;
  state.activeColor = o.activeColor ?? 'a';
  state.current = o.current ?? 0;
  state.direction = o.direction ?? 1;
  state.penalty = o.penalty ? { amount: o.penalty } : null;
  state.now = o.now ?? 0;
  state.turnCount = o.turnCount ?? 1;
  const stage = o.stage ?? 'choose';
  state.turn = {
    stage,
    after: stage === 'drawnDecision' ? 'drawnDecision' : 'choose',
    drawnCard: o.drawnCard ?? null,
    deadline: null,
  };
  return state;
}

/** Applies a move that must succeed. */
export function ok(state: MatchState, move: Move): { state: MatchState; events: EngineEvent[] } {
  const result = apply(state, move);
  if (!result.ok) throw new Error(`expected ${move.type} to be accepted, got ${result.error}`);
  return result;
}

/**
 * Applies a move that must be rejected with `code`, and checks the AC-12 promise: the
 * result carries the very same state object, which is not mutated.
 */
export function rejects(state: MatchState, move: Move, code: ErrorCode): void {
  const before = JSON.stringify(state);
  const result: ApplyResult = apply(state, move);
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.error).toBe(code);
  expect(result.state).toBe(state);
  expect(JSON.stringify(state)).toBe(before);
}

/** Applies a list of moves that must all succeed, collecting events. */
export function run(
  state: MatchState,
  moves: Move[],
): { state: MatchState; events: EngineEvent[] } {
  let s = state;
  const events: EngineEvent[] = [];
  for (const m of moves) {
    const r = ok(s, m);
    s = r.state;
    events.push(...r.events);
  }
  return { state: s, events };
}

/** Every card id in a state, in one sorted list (for the conservation check, AC-2). */
export function allCards(state: MatchState): CardId[] {
  return [...state.seats.flatMap((s) => s.hand), ...state.drawPile, ...state.discard].sort(
    (a, b) => a - b,
  );
}

export function eventTypes(events: EngineEvent[]): string[] {
  return events.map((e) => e.type);
}
