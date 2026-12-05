// createMatch (AC-1), in the fixed setup order the spec sets, because it decides how the
// RNG is used: seed, build deck, shuffle once, deal round robin, flip a number start card,
// put flipped non numbers back with one reshuffle, then draw the first seat.

import { cardOf, deckFor, isNumberCard } from './cards';
import { isCharacterId, type CharacterId } from './characters';
import { randInt, seedRng, shuffle } from './rng';
import { emit, type Ctx } from './rules/context';
import { unbuiltTwists } from './rules/twists';
import type { CardId, EngineEvent, MatchState, Setup, SeatState } from './types';
import { ENGINE_VERSION } from './version';

function emptySeat(characterId: CharacterId | null): SeatState {
  return {
    hand: [],
    meter: 0,
    characterId,
    calledBlitz: false,
    frozen: false,
    shield: 0,
    stats: {
      cardsPlayed: 0,
      chains: 0,
      longestChain: 0,
      slams: 0,
      stacksPassed: 0,
      bombBlasts: 0,
      blitzMisses: 0,
      timeouts: 0,
      powersFired: 0,
    },
  };
}

/** Throws on an invalid setup: a programmer error, never a player mistake. */
function assertValidSetup(setup: Setup): void {
  const { seed, rules, characters } = setup;
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff) {
    throw new RangeError(`createMatch: seed must be a u32, got ${seed}`);
  }
  if (rules.seats !== 2 && rules.seats !== 3 && rules.seats !== 4) {
    throw new RangeError(`createMatch: seats must be 2, 3 or 4, got ${rules.seats}`);
  }
  if (!Number.isInteger(rules.handSize) || rules.handSize < 1) {
    throw new RangeError(`createMatch: handSize must be a positive integer, got ${rules.handSize}`);
  }
  if (rules.seats * rules.handSize > 64) {
    throw new RangeError('createMatch: the deal would leave too few cards to start');
  }
  if (characters !== undefined && characters.length !== rules.seats) {
    throw new RangeError(`createMatch: characters must have one entry per seat (${rules.seats})`);
  }
  // Characters (spec 0008 AC-1, AC-7): real ids only, each at most once, and only with the meter.
  const picked = (characters ?? []).filter((id) => id !== null);
  for (const id of picked) {
    if (!isCharacterId(id)) throw new RangeError(`createMatch: unknown character ${String(id)}`);
  }
  if (new Set(picked).size !== picked.length) {
    throw new RangeError('createMatch: a character may sit at only one seat');
  }
  if (picked.length > 0 && !rules.twists.meter) {
    throw new RangeError('createMatch: characters need the meter twist');
  }
  // Shot Clock (spec 0010 AC-1): a move held for a slam window always resolves before a turn
  // deadline, because both clocks outlast the window.
  if (!(rules.turnMs > rules.slamWindowMs) || !(rules.drawDecisionMs > rules.slamWindowMs)) {
    throw new RangeError('createMatch: turnMs and drawDecisionMs must be above slamWindowMs');
  }
  // Hot Potato Bomb (spec 0011 AC-1): the fuse is drawn from [fuseMinMs, fuseMaxMs].
  const { fuseMinMs, fuseMaxMs } = rules;
  if (
    !Number.isInteger(fuseMinMs) ||
    fuseMinMs < 1 ||
    !Number.isInteger(fuseMaxMs) ||
    fuseMaxMs < 1
  ) {
    throw new RangeError('createMatch: fuseMinMs and fuseMaxMs must be positive integers');
  }
  if (fuseMinMs > fuseMaxMs) {
    throw new RangeError('createMatch: fuseMinMs must not be above fuseMaxMs');
  }
  const unbuilt = unbuiltTwists(rules);
  if (unbuilt.length > 0) {
    const list = unbuilt.map((t) => `${t.twist} (${t.feature}, ${t.acs})`).join(', ');
    throw new Error(`createMatch: twist rules not built yet: ${list}`);
  }
}

export function createMatch(setup: Setup): { state: MatchState; events: EngineEvent[] } {
  assertValidSetup(setup);
  const { seed, rules } = setup;
  const rng = seedRng(seed);

  const drawPile = shuffle(rng, deckFor(rules));
  const seats = Array.from({ length: rules.seats }, (_, i) =>
    emptySeat(setup.characters?.[i] ?? null),
  );
  for (let round = 0; round < rules.handSize; round++) {
    for (const seat of seats) seat.hand.push(drawPile.pop() as CardId);
  }

  const flipped: CardId[] = [];
  let start: CardId | undefined;
  while (start === undefined) {
    const card = drawPile.pop();
    if (card === undefined) throw new Error('Engine bug: no number card left to start');
    if (isNumberCard(cardOf(card))) start = card;
    else flipped.push(card);
  }
  if (flipped.length > 0) {
    drawPile.push(...flipped);
    shuffle(rng, drawPile);
  }
  const current = randInt(rng, rules.seats);

  const state: MatchState = {
    engineVersion: ENGINE_VERSION,
    rules: { ...rules, twists: { ...rules.twists } },
    seed,
    rng,
    now: 0,
    phase: 'playing',
    seats,
    drawPile,
    discard: [start],
    activeColor: cardOf(start).color ?? 'a',
    current,
    direction: 1,
    turn: { stage: 'awaitingSettle', after: 'choose', drawnCard: null, deadline: null },
    penalty: null,
    slamWindow: null,
    heldMove: null,
    blitzWindows: [],
    bomb: null,
    turnCount: 1,
    result: null,
  };

  const ctx: Ctx = { state, events: [], at: 0 };
  emit(ctx, { type: 'matchCreated', seats: rules.seats, seed, engineVersion: ENGINE_VERSION });
  emit(ctx, { type: 'dealt', handCounts: seats.map((s) => s.hand.length) });
  emit(ctx, { type: 'startCardFlipped', card: start, returned: flipped.length });
  emit(ctx, { type: 'turnStarted', seat: current, turnCount: 1 });
  return { state, events: ctx.events };
}
