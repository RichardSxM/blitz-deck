// Characters and Blitz Powers (spec 0008 AC-1 to AC-6): firing and its rejections, Freeze,
// Wildfire, Steal and Shield, and the hints `legalPlays` gives for each.

import { CHARACTER_IDS, CHARACTERS, rotateCharacters } from '../characters';
import type { CharacterId, EngineEvent, MatchState, Move } from '../types';
import { legalPlays, view } from '../view';
import {
  act,
  craft,
  eventTypes,
  num,
  ok,
  rejects,
  run,
  wild,
  wild4,
  type CraftOptions,
} from './support/fixtures';

const BLITZ = { twists: { chains: true, meter: true } };

const ofType = <T extends EngineEvent['type']>(events: EngineEvent[], type: T) =>
  events.filter((e): e is Extract<EngineEvent, { type: T }> => e.type === type);

interface SeatSetup {
  characterId?: CharacterId | null;
  meter?: number;
  frozen?: boolean;
  shield?: 0 | 1 | 2;
}

/** A Blitz state (chains and meter on), seat 0 to choose, with seat details set per seat. */
function powerState(o: Partial<CraftOptions> & { seatSetup?: SeatSetup[] } = {}): MatchState {
  const { seatSetup = [], ...rest } = o;
  const s = craft({
    hands: [
      [num('a', 5), num('a', 6), num('b', 7), num('c', 9)],
      [num('d', 1), num('d', 2), num('d', 3)],
      [num('b', 1), num('b', 2), num('b', 3)],
    ],
    discard: [num('a', 3)],
    activeColor: 'a',
    rules: BLITZ,
    ...rest,
  });
  s.seats.forEach((seat, i) => {
    const set = seatSetup[i] ?? {};
    seat.characterId = set.characterId ?? null;
    seat.meter = set.meter ?? 0;
    seat.frozen = set.frozen ?? false;
    seat.shield = set.shield ?? 0;
  });
  return s;
}

/** Seat 0 holds `characterId` with a full meter. */
const armed = (characterId: CharacterId, o: Parameters<typeof powerState>[0] = {}) => {
  const seatSetup = [...(o.seatSetup ?? [])];
  seatSetup[0] = { ...seatSetup[0], characterId, meter: 5 };
  return powerState({ ...o, seatSetup });
};

const fire = (args?: unknown, seat = 0): Move =>
  ({ type: 'firePower', seat, at: 100, ...(args === undefined ? {} : { args }) }) as Move;

/** Fires, settles, then plays `card` from seat 0. */
const fireThenPlay = (s: MatchState, args: unknown, card: number) =>
  run(s, [
    fire(args),
    { type: 'settle', at: 200 },
    { type: 'play', seat: 0, cards: [card], at: 300 },
  ]);

describe('roster (AC-1)', () => {
  it('lists four characters, one power each', () => {
    expect(CHARACTER_IDS).toEqual(['frostbyte', 'ember', 'glitch', 'aegis']);
    expect(CHARACTER_IDS.map((id) => CHARACTERS[id].powerId)).toEqual([
      'freeze',
      'wildfire',
      'steal',
      'shield',
    ]);
  });

  it('rotates characters by seat and seed for the arena (AC-22)', () => {
    expect(rotateCharacters(0, 4)).toEqual(['frostbyte', 'ember', 'glitch', 'aegis']);
    expect(rotateCharacters(3, 4)).toEqual(['aegis', 'frostbyte', 'ember', 'glitch']);
    expect(rotateCharacters(5, 2)).toEqual(['ember', 'glitch']);
  });
});

describe('firePower (AC-2)', () => {
  it('empties the meter, records the fire, and waits for settle on the same seat', () => {
    const s = armed('frostbyte');
    const r = ok(s, fire({ target: 1 }));
    expect(r.state.seats[0]?.meter).toBe(0);
    expect(r.state.seats[0]?.stats.powersFired).toBe(1);
    expect(r.events).toEqual([
      { type: 'meterChanged', at: 100, seat: 0, meter: 0 },
      {
        type: 'powerFired',
        at: 100,
        seat: 0,
        characterId: 'frostbyte',
        powerId: 'freeze',
        target: 1,
      },
      { type: 'frozen', at: 100, seat: 1, by: 0 },
    ]);
    expect(r.state.current).toBe(0);
    expect(r.state.turnCount).toBe(s.turnCount);
    expect(r.state.turn).toEqual({
      stage: 'awaitingSettle',
      after: 'choose',
      drawnCard: null,
      deadline: null,
    });
    const settled = ok(r.state, { type: 'settle', at: 200 });
    expect(settled.state.turn.stage).toBe('choose');
    // The meter is empty now: no second fire.
    rejects(settled.state, { ...fire({ target: 2 }), at: 300 }, 'METER_NOT_FULL');
  });

  it('rejects in the fixed order, changing nothing', () => {
    rejects(armed('frostbyte'), fire({ target: 1 }, 1), 'NOT_YOUR_TURN');
    rejects(
      armed('frostbyte', { stage: 'drawnDecision', drawnCard: num('a', 5) }),
      fire({ target: 1 }),
      'NOT_DRAWN_CARD',
    );
    rejects(powerState({ seatSetup: [{ meter: 5 }] }), fire({ target: 1 }), 'NO_POWER');
    rejects(
      powerState({ seatSetup: [{ characterId: 'frostbyte', meter: 4 }] }),
      fire({ target: 1 }),
      'METER_NOT_FULL',
    );
    // A blocked power is NO_TARGET even with bad args: canFire comes first.
    const everyoneShielded = armed('frostbyte', {
      seatSetup: [{}, { shield: 2 }, { shield: 1 }],
    });
    rejects(everyoneShielded, fire({ target: 1 }), 'NO_TARGET');
    rejects(everyoneShielded, fire('nonsense'), 'NO_TARGET');
    // The time contract runs before the power's own checks (spec 0002 AC-13).
    rejects(armed('frostbyte', { stage: 'awaitingSettle' }), fire({ target: 1 }), 'NOT_SETTLED');
    rejects(
      armed('frostbyte', { rules: { twists: { chains: true } } }),
      fire({ target: 1 }),
      'TWIST_DISABLED',
    );
  });

  it.each([
    ['no args', undefined],
    ['null', null],
    ['a number', 1],
    ['an array', [1]],
    ['the wrong key', { cards: [1] }],
    ['an extra key', { target: 1, cards: [] }],
    ['itself', { target: 0 }],
    ['a seat that does not exist', { target: 3 }],
    ['a fractional seat', { target: 1.5 }],
    ['a string seat', { target: '1' }],
  ])('rejects a target power given %s (BAD_POWER_ARGS)', (_name, args) => {
    rejects(armed('frostbyte'), fire(args), 'BAD_POWER_ARGS');
    rejects(
      armed('glitch', { seatSetup: [{}, { meter: 2 }, { meter: 2 }] }),
      fire(args),
      'BAD_POWER_ARGS',
    );
  });

  it('may fire while a stack is aimed at you', () => {
    const s = armed('aegis', {
      hands: [[act('b', 'draw2'), num('c', 9)], [num('d', 1)], [num('b', 1)]],
      discard: [act('a', 'draw2')],
      penalty: 2,
    });
    expect(legalPlays(view(s, 0)).canFirePower).toBe(true);
    const r = ok(s, fire());
    expect(r.state.penalty).toEqual({ amount: 2 });
  });

  it('is never offered off turn, and gives no hints off turn', () => {
    const s = armed('frostbyte');
    const other = legalPlays(view(s, 1));
    expect(other).toMatchObject({
      canFirePower: false,
      powerTargets: [],
      powerCards: [],
      fireBlock: null,
    });
    const notFull = legalPlays(
      view(powerState({ seatSetup: [{ characterId: 'frostbyte', meter: 4 }] }), 0),
    );
    expect(notFull).toMatchObject({ canFirePower: false, powerTargets: [], fireBlock: null });
  });

  it('never exposes the shield counter in a view', () => {
    const s = powerState({ seatSetup: [{ shield: 2 }, { shield: 1 }] });
    for (let seat = 0; seat < 3; seat++) {
      const v = view(s, seat);
      expect(JSON.stringify(v)).not.toContain('"shield":');
      expect(v.seats.map((x) => x.shielded)).toEqual([true, true, false]);
    }
    expect(view(s, 0).shielded).toBe(true);
    expect(view(s, 2).shielded).toBe(false);
  });
});

describe('Freeze (AC-3)', () => {
  it('targets rivals that are neither frozen nor shielded', () => {
    const s = armed('frostbyte', {
      hands: [[num('a', 5), num('a', 6), num('b', 7)], [num('d', 1)], [num('b', 1)], [num('c', 1)]],
      seatSetup: [{}, { frozen: true }, { shield: 1 }],
    });
    const legal = legalPlays(view(s, 0));
    expect(legal).toMatchObject({ canFirePower: true, powerTargets: [3], fireBlock: null });
    rejects(s, fire({ target: 1 }), 'BAD_POWER_ARGS');
    rejects(s, fire({ target: 2 }), 'BAD_POWER_ARGS');
    ok(s, fire({ target: 3 }));
  });

  it('is blocked with noTarget when no rival can be hit', () => {
    const s = armed('frostbyte', { seatSetup: [{}, { frozen: true }, { shield: 2 }] });
    expect(legalPlays(view(s, 0))).toMatchObject({
      canFirePower: false,
      powerTargets: [],
      fireBlock: 'noTarget',
    });
    rejects(s, fire({ target: 1 }), 'NO_TARGET');
  });

  it("skips the frozen seat's next turn, which thaws it", () => {
    const s = armed('frostbyte');
    const r = fireThenPlay(s, { target: 1 }, num('a', 5));
    const after = r.events.slice(r.events.findIndex((e) => e.type === 'cardsPlayed'));
    expect(after).toEqual([
      { type: 'cardsPlayed', at: 300, seat: 0, cards: [num('a', 5)] },
      { type: 'turnSkipped', at: 300, seat: 1, reason: 'freeze' },
      { type: 'turnStarted', at: 300, seat: 2, turnCount: s.turnCount + 1 },
    ]);
    expect(r.state.seats[1]?.frozen).toBe(false);
    expect(r.state.current).toBe(2);
  });

  it('honors the direction of play', () => {
    const r = fireThenPlay(armed('frostbyte', { direction: -1 }), { target: 2 }, num('a', 5));
    expect(ofType(r.events, 'turnSkipped')).toEqual([
      { type: 'turnSkipped', at: 300, seat: 2, reason: 'freeze' },
    ]);
    expect(r.state.current).toBe(1);
  });

  it('gives you the next turn on a 2 seat table', () => {
    const s = armed('frostbyte', {
      hands: [[num('a', 5), num('a', 6), num('b', 7)], [num('d', 1)]],
    });
    const r = fireThenPlay(s, { target: 1 }, num('a', 5));
    expect(r.state.current).toBe(0);
    expect(r.state.seats[1]?.frozen).toBe(false);
  });

  it('makes a frozen seat take a stack aimed at it, then skips it', () => {
    const s = armed('frostbyte', {
      hands: [[act('a', 'draw2'), num('a', 6), num('b', 7)], [num('d', 1)], [num('b', 1)]],
    });
    const r = fireThenPlay(s, { target: 1 }, act('a', 'draw2'));
    expect(ofType(r.events, 'penaltyStacked')[0]).toMatchObject({ target: 1, amount: 2 });
    const tail = eventTypes(r.events.slice(r.events.findIndex((e) => e.type === 'penaltyStacked')));
    expect(tail).toEqual([
      'penaltyStacked',
      'cardDrawn',
      'cardDrawn',
      'penaltyTaken',
      'turnSkipped',
      'turnStarted',
    ]);
    expect(ofType(r.events, 'penaltyTaken')[0]).toMatchObject({ seat: 1, amount: 2, drawn: 2 });
    expect(r.state.seats[1]?.hand).toHaveLength(3);
    expect(r.state.penalty).toBeNull();
    expect(r.state.current).toBe(2);
  });

  it('survives a Block that skips the frozen seat', () => {
    const s = armed('frostbyte', {
      hands: [[act('a', 'skip'), num('a', 6), num('b', 7)], [num('d', 1)], [num('b', 1)]],
    });
    const r = fireThenPlay(s, { target: 1 }, act('a', 'skip'));
    expect(ofType(r.events, 'turnSkipped')).toEqual([{ type: 'turnSkipped', at: 300, seat: 1 }]);
    expect(r.state.seats[1]?.frozen).toBe(true);
    expect(r.state.current).toBe(2);
  });
});

describe('Wildfire (AC-4)', () => {
  const hand = [num('a', 5), act('a', 'skip'), num('b', 7), wild(), wild4()];

  it('may burn cards of the active color only, never wilds', () => {
    const s = armed('ember', { hands: [hand, [num('d', 1)], [num('b', 1)]] });
    expect(legalPlays(view(s, 0))).toMatchObject({
      canFirePower: true,
      powerCards: [num('a', 5), act('a', 'skip')],
      powerTargets: [],
      fireBlock: null,
    });
    rejects(s, fire({ cards: [num('b', 7)] }), 'BAD_POWER_ARGS');
    rejects(s, fire({ cards: [wild()] }), 'BAD_POWER_ARGS');
  });

  it('burns under the top card, leaving the top, the color and the stats alone', () => {
    const s = armed('ember', {
      hands: [hand, [num('d', 1)], [num('b', 1)]],
      discard: [num('c', 2), num('a', 3)],
    });
    const r = ok(s, fire({ cards: [act('a', 'skip'), num('a', 5)] }));
    expect(r.state.seats[0]?.hand).toEqual([num('b', 7), wild(), wild4()]);
    // The last arg sits nearest the top.
    expect(r.state.discard).toEqual([num('c', 2), act('a', 'skip'), num('a', 5), num('a', 3)]);
    expect(r.state.activeColor).toBe('a');
    expect(r.state.seats[0]?.stats).toMatchObject({ cardsPlayed: 0, chains: 0, longestChain: 0 });
    expect(eventTypes(r.events)).toEqual(['meterChanged', 'powerFired']);
    expect(ofType(r.events, 'powerFired')[0]).toMatchObject({
      powerId: 'wildfire',
      cards: [act('a', 'skip'), num('a', 5)],
    });
    // A burned Block's action does not trigger: the turn stays with seat 0.
    expect(r.state.current).toBe(0);
  });

  it('never burns a Bomb card (AC-25)', () => {
    // Bomb cards are ids 104 and 105, with no color, so no active color can make them burnable.
    const bomb = 104;
    const s = armed('ember', {
      hands: [[bomb, num('a', 5), wild(), wild4(), num('b', 7)], [num('d', 1)], [num('b', 1)]],
    });
    expect(legalPlays(view(s, 0)).powerCards).toEqual([num('a', 5)]);
    rejects(s, fire({ cards: [bomb] }), 'BAD_POWER_ARGS');
    rejects(s, fire({ cards: [num('a', 5), bomb] }), 'BAD_POWER_ARGS');
  });

  it('always leaves at least 2 cards', () => {
    const three = [num('a', 5), num('a', 6), num('a', 7)];
    const s = armed('ember', { hands: [three, [num('d', 1)], [num('b', 1)]] });
    expect(legalPlays(view(s, 0)).powerCards).toEqual(three);
    rejects(s, fire({ cards: [num('a', 5), num('a', 6)] }), 'BAD_POWER_ARGS');
    const r = ok(s, fire({ cards: [num('a', 6)] }));
    expect(r.state.seats[0]?.hand).toEqual([num('a', 5), num('a', 7)]);
    expect(r.state.blitzWindows).toEqual([]);
  });

  it('cannot fire from 2 cards, or with no card of the color (noCards)', () => {
    const two = armed('ember', {
      hands: [[num('a', 5), num('a', 6)], [num('d', 1)], [num('b', 1)]],
    });
    expect(legalPlays(view(two, 0))).toMatchObject({
      canFirePower: false,
      powerCards: [],
      fireBlock: 'noCards',
    });
    rejects(two, fire({ cards: [num('a', 5)] }), 'NO_TARGET');
    const offColor = armed('ember', {
      hands: [[num('b', 5), num('c', 6), wild()], [num('d', 1)], [num('b', 1)]],
    });
    expect(legalPlays(view(offColor, 0)).fireBlock).toBe('noCards');
  });

  it.each([
    ['no args', undefined],
    ['a target', { target: 1 }],
    ['no cards', { cards: [] }],
    ['three cards', { cards: [num('a', 5), num('a', 6), num('a', 7)] }],
    ['a repeated card', { cards: [num('a', 5), num('a', 5)] }],
    ['a card not in hand', { cards: [num('a', 9)] }],
    ['an extra key', { cards: [num('a', 5)], target: 1 }],
    ['cards not in a list', { cards: num('a', 5) }],
  ])('rejects %s (BAD_POWER_ARGS)', (_name, args) => {
    const s = armed('ember', {
      hands: [[num('a', 5), num('a', 6), num('a', 7), num('b', 1)], [num('d', 1)], [num('b', 2)]],
    });
    rejects(s, fire(args), 'BAD_POWER_ARGS');
  });
});

describe('Steal (AC-5)', () => {
  it('targets rivals with meter and no shield', () => {
    const s = armed('glitch', {
      hands: [[num('a', 5)], [num('d', 1)], [num('b', 1)], [num('c', 1)]],
      seatSetup: [{}, { meter: 0 }, { meter: 3, shield: 1 }, { meter: 1, frozen: true }],
    });
    expect(legalPlays(view(s, 0))).toMatchObject({ canFirePower: true, powerTargets: [3] });
  });

  it('takes a full rival meter one short of full, disarming it, never arming you', () => {
    const s = armed('glitch', { seatSetup: [{}, { meter: 5, characterId: 'aegis' }] });
    const r = ok(s, fire({ target: 1 }));
    expect(r.state.seats[0]?.meter).toBe(4);
    expect(r.state.seats[1]?.meter).toBe(0);
    expect(r.events.slice(2)).toEqual([
      { type: 'meterChanged', at: 100, seat: 1, meter: 0 },
      { type: 'meterChanged', at: 100, seat: 0, meter: 4 },
    ]);
    expect(eventTypes(r.events)).not.toContain('powerArmed');
    expect(view(r.state, 0).seats[1]?.powerArmed).toBe(false);
  });

  it('takes a partial meter as it is', () => {
    const r = ok(armed('glitch', { seatSetup: [{}, {}, { meter: 2 }] }), fire({ target: 2 }));
    expect(r.state.seats[0]?.meter).toBe(2);
    expect(r.state.seats[2]?.meter).toBe(0);
  });

  it('is blocked with noTarget when every rival meter is empty', () => {
    const s = armed('glitch');
    expect(legalPlays(view(s, 0)).fireBlock).toBe('noTarget');
    rejects(s, fire({ target: 1 }), 'NO_TARGET');
  });
});

describe('Shield (AC-6)', () => {
  it('goes up with no args, and makes the seat untargetable', () => {
    const s = armed('aegis', { seatSetup: [{}, { characterId: 'frostbyte', meter: 5 }] });
    rejects(s, fire({}), 'BAD_POWER_ARGS');
    rejects(s, fire(null), 'BAD_POWER_ARGS');
    rejects(s, fire({ target: 1 }), 'BAD_POWER_ARGS');
    const r = ok(s, fire());
    expect(r.events.slice(1)).toEqual([
      { type: 'powerFired', at: 100, seat: 0, characterId: 'aegis', powerId: 'shield' },
      { type: 'shieldUp', at: 100, seat: 0 },
    ]);
    expect(r.state.seats[0]?.shield).toBe(2);
    // Seat 1's Freeze can no longer pick seat 0.
    const theirs = r.state;
    theirs.current = 1;
    theirs.turn = { stage: 'choose', after: 'choose', drawnCard: null, deadline: null };
    expect(legalPlays(view(theirs, 1)).powerTargets).toEqual([2]);
  });

  it('is blocked with shielded when already up', () => {
    const s = armed('aegis', { seatSetup: [{ shield: 1 }] });
    expect(legalPlays(view(s, 0))).toMatchObject({ canFirePower: false, fireBlock: 'shielded' });
    rejects(s, fire(), 'NO_TARGET');
  });

  it('lasts until the end of your next turn', () => {
    const s = armed('aegis', {
      hands: [
        [num('a', 5), num('a', 6), num('b', 7)],
        [num('a', 1), num('d', 2)],
        [num('a', 2), num('b', 3)],
      ],
    });
    const first = fireThenPlay(s, undefined, num('a', 5));
    expect(first.state.seats[0]?.shield).toBe(1);
    expect(eventTypes(first.events)).not.toContain('shieldDown');
    const round = run(first.state, [
      { type: 'settle', at: 400 },
      { type: 'play', seat: 1, cards: [num('a', 1)], at: 500 },
      { type: 'settle', at: 600 },
      { type: 'play', seat: 2, cards: [num('a', 2)], at: 700 },
    ]);
    expect(round.state.seats[0]?.shield).toBe(1);
    expect(view(round.state, 1).seats[0]?.shielded).toBe(true);
    const own = run(round.state, [
      { type: 'settle', at: 800 },
      { type: 'play', seat: 0, cards: [num('a', 6)], at: 900 },
    ]);
    expect(own.state.seats[0]?.shield).toBe(0);
    expect(ofType(own.events, 'shieldDown')).toEqual([
      { type: 'shieldDown', at: 900, seat: 0, reason: 'expired' },
    ]);
  });

  it('counts a Block skip as a turn: Blocked twice, the shield is gone', () => {
    const s = powerState({
      hands: [[act('a', 'skip'), act('a', 'skip', 1), num('b', 7)], [num('d', 1)], [num('b', 1)]],
      seatSetup: [{}, { shield: 2 }],
    });
    const once = ok(s, { type: 'play', seat: 0, cards: [act('a', 'skip')], at: 0 });
    expect(once.state.seats[1]?.shield).toBe(1);
    once.state.current = 0;
    once.state.turn = { stage: 'choose', after: 'choose', drawnCard: null, deadline: null };
    const twice = ok(once.state, { type: 'play', seat: 0, cards: [act('a', 'skip', 1)], at: 0 });
    expect(twice.state.seats[1]?.shield).toBe(0);
    expect(ofType(twice.events, 'shieldDown')).toEqual([
      { type: 'shieldDown', at: 0, seat: 1, reason: 'expired' },
    ]);
  });

  it('bounces a stack it would take on to the next seat, which may answer it', () => {
    const s = armed('aegis', {
      hands: [[num('b', 5), num('c', 6)], [act('c', 'draw2'), num('d', 2)], [num('b', 1)]],
      discard: [act('a', 'draw2')],
      penalty: 2,
      seatSetup: [{}, { characterId: 'ember' }],
    });
    const r = run(s, [fire(), { type: 'settle', at: 200 }, { type: 'draw', seat: 0, at: 300 }]);
    const after = r.events.slice(r.events.findIndex((e) => e.type === 'penaltyBounced'));
    expect(after).toEqual([
      { type: 'penaltyBounced', at: 300, from: 0, to: 1, amount: 2 },
      { type: 'shieldDown', at: 300, seat: 0, reason: 'bounced' },
      { type: 'turnStarted', at: 300, seat: 1, turnCount: s.turnCount + 1 },
    ]);
    expect(r.state.seats[0]?.hand).toHaveLength(2);
    expect(r.state.seats[0]?.shield).toBe(0);
    expect(r.state.penalty).toEqual({ amount: 2 });
    expect(r.state.current).toBe(1);
    // A bounce counts in no stat.
    expect(r.state.seats[0]?.stats).toMatchObject({ stacksPassed: 0, cardsPlayed: 0 });
    // The next seat answers with a +2 and earns the usual meter.
    const answer = run(r.state, [
      { type: 'settle', at: 400 },
      { type: 'play', seat: 1, cards: [act('c', 'draw2')], at: 500 },
    ]);
    expect(answer.state.seats[1]?.meter).toBe(1);
    expect(answer.state.penalty).toEqual({ amount: 4 });
  });

  it('bounces into a frozen seat, which takes the stack and is skipped', () => {
    const s = powerState({
      hands: [[num('b', 5)], [num('d', 1)], [num('b', 1)]],
      discard: [act('a', 'draw2')],
      penalty: 2,
      seatSetup: [{ shield: 1 }, { frozen: true }],
    });
    const r = ok(s, { type: 'draw', seat: 0, at: 0 });
    expect(eventTypes(r.events)).toEqual([
      'penaltyBounced',
      'shieldDown',
      'cardDrawn',
      'cardDrawn',
      'penaltyTaken',
      'turnSkipped',
      'turnStarted',
    ]);
    expect(r.state.seats[1]?.hand).toHaveLength(3);
    expect(r.state.current).toBe(2);
    expect(r.state.penalty).toBeNull();
  });

  it('bounces again off another shield', () => {
    const s = powerState({
      hands: [[num('b', 5)], [num('d', 1)], [num('b', 1)]],
      discard: [act('a', 'draw2')],
      penalty: 2,
      seatSetup: [{ shield: 1 }, { shield: 2 }],
    });
    const r = run(s, [
      { type: 'draw', seat: 0, at: 0 },
      { type: 'settle', at: 0 },
      { type: 'draw', seat: 1, at: 100 },
    ]);
    expect(ofType(r.events, 'penaltyBounced').map((e) => [e.from, e.to])).toEqual([
      [0, 1],
      [1, 2],
    ]);
    expect(r.state.current).toBe(2);
    expect(r.state.penalty).toEqual({ amount: 2 });
  });

  it('never bounces the stack forced by a seat going out', () => {
    const s = powerState({
      hands: [[act('a', 'draw2')], [num('d', 1)], [num('b', 1)]],
      seatSetup: [{}, { shield: 2 }],
    });
    const r = ok(s, { type: 'play', seat: 0, cards: [act('a', 'draw2')], blitz: false, at: 0 });
    expect(eventTypes(r.events)).not.toContain('penaltyBounced');
    expect(ofType(r.events, 'penaltyTaken')[0]).toMatchObject({ seat: 1, amount: 2 });
    expect(r.state.phase).toBe('over');
  });

  it('bounces at once when fired facing a stack and the stack is then taken', () => {
    const s = armed('aegis', {
      hands: [[num('b', 5), num('c', 6)], [num('d', 1)], [num('b', 1)]],
      discard: [wild4()],
      activeColor: 'b',
      penalty: 4,
    });
    const r = run(s, [fire(), { type: 'settle', at: 200 }, { type: 'draw', seat: 0, at: 300 }]);
    expect(ofType(r.events, 'penaltyBounced')).toEqual([
      { type: 'penaltyBounced', at: 300, from: 0, to: 1, amount: 4 },
    ]);
    expect(r.state.seats[0]?.shield).toBe(0);
  });
});
