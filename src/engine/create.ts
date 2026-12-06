// createMatch (AC-1), in the fixed setup order the spec sets, because it decides how the
// RNG is used: seed, build deck, shuffle once, deal round robin, flip a number start card,
// put flipped non numbers back with one reshuffle, then draw the first seat.

import { cardOf, deckFor, isNumberCard } from './cards';
import { isCharacterId, type CharacterId } from './characters';
import { randInt, seedRng, shuffle } from './rng';
import { emit, type Ctx } from './rules/context';
import { unbuiltTwists } from './rules/twists';
import type { CardId, Deal, EngineEvent, MatchState, Setup, SeatState } from './types';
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

/** Spec 0013 AC-1: an exact deal. Every failure is a programmer error. */
function assertValidDeal(setup: Setup): void {
  const { rules, characters } = setup;
  const deal = setup.deal as Deal;
  const deck = new Set(deckFor(rules));
  if (!Array.isArray(deal.hands) || deal.hands.length !== rules.seats) {
    throw new RangeError(`createMatch: deal.hands must have one hand per seat (${rules.seats})`);
  }
  for (const hand of deal.hands) {
    if (!Array.isArray(hand) || hand.length < 1 || hand.length > 20) {
      throw new RangeError('createMatch: each dealt hand must hold 1 to 20 cards');
    }
  }
  if (!Array.isArray(deal.drawTop))
    throw new RangeError('createMatch: deal.drawTop must be a list');
  const used = [...deal.hands.flat(), deal.start, ...deal.drawTop];
  for (const id of used) {
    if (!deck.has(id)) throw new RangeError(`createMatch: card ${String(id)} is not in this deck`);
  }
  if (new Set(used).size !== used.length) {
    throw new RangeError('createMatch: a card may be dealt only once');
  }
  if (!isNumberCard(cardOf(deal.start))) {
    throw new RangeError('createMatch: the dealt start card must be a number card');
  }
  if (!Number.isInteger(deal.first) || deal.first < 0 || deal.first >= rules.seats) {
    throw new RangeError(`createMatch: deal.first must be a seat, got ${deal.first}`);
  }
  if (used.length >= deck.size) {
    throw new RangeError('createMatch: the deal must leave at least 1 card in the deck');
  }
  if (deal.meters !== undefined) {
    if (!rules.twists.meter) throw new RangeError('createMatch: deal.meters needs the meter twist');
    if (!Array.isArray(deal.meters) || deal.meters.length !== rules.seats) {
      throw new RangeError(`createMatch: deal.meters must have one entry per seat`);
    }
    deal.meters.forEach((m, seat) => {
      if (!Number.isInteger(m) || m < 0 || m > rules.meterMax) {
        throw new RangeError(`createMatch: meter ${m} is outside 0 to ${rules.meterMax}`);
      }
      if (m === rules.meterMax && (characters?.[seat] ?? null) === null) {
        throw new RangeError('createMatch: a full meter needs a character at that seat');
      }
    });
  }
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
  if (setup.deal !== undefined) {
    assertValidDeal(setup);
  } else {
    if (!Number.isInteger(rules.handSize) || rules.handSize < 1) {
      throw new RangeError(
        `createMatch: handSize must be a positive integer, got ${rules.handSize}`,
      );
    }
    if (rules.seats * rules.handSize > 64) {
      throw new RangeError('createMatch: the deal would leave too few cards to start');
    }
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
  const seats = Array.from({ length: rules.seats }, (_, i) =>
    emptySeat(setup.characters?.[i] ?? null),
  );

  let drawPile: CardId[];
  let start: CardId | undefined;
  let current: number;
  const flipped: CardId[] = [];
  const deal = setup.deal;
  if (deal !== undefined) {
    // Spec 0013 AC-1: the named cards go exactly where the deal says; the rest shuffle once
    // under `drawTop`, whose first card is drawn first (the pile's top is its last element).
    deal.hands.forEach((hand, i) => {
      (seats[i] as SeatState).hand = [...hand];
    });
    const used = new Set([...deal.hands.flat(), deal.start, ...deal.drawTop]);
    const rest = shuffle(
      rng,
      deckFor(rules).filter((id) => !used.has(id)),
    );
    drawPile = [...rest, ...[...deal.drawTop].reverse()];
    start = deal.start;
    current = deal.first;
    deal.meters?.forEach((m, i) => {
      (seats[i] as SeatState).meter = m;
    });
  } else {
    drawPile = shuffle(rng, deckFor(rules));
    for (let round = 0; round < rules.handSize; round++) {
      for (const seat of seats) seat.hand.push(drawPile.pop() as CardId);
    }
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
    current = randInt(rng, rules.seats);
  }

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
