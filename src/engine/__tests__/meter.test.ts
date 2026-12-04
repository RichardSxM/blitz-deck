// The Blitz Meter and powers (spec 0002 AC-20; spec 0007 AC-1). Fills, the cap, firePower,
// the test.surge power and its errors, and `builtTwists()`.

import { createMatch } from '../create';
import { resolveRules } from '../ruleset';
import { builtTwists } from '../rules/twists';
import type { EngineEvent, MatchState } from '../types';
import { legalPlays, view } from '../view';
import { act, craft, eventTypes, num, ok, rejects, type CraftOptions } from './support/fixtures';

const BLITZ = { twists: { chains: true, meter: true } };

const ofType = <T extends EngineEvent['type']>(events: EngineEvent[], type: T) =>
  events.filter((e): e is Extract<EngineEvent, { type: T }> => e.type === type);

function meterState(
  o: Partial<CraftOptions> & { meter?: number; characterId?: string | null } = {},
): MatchState {
  const { meter = 0, characterId = null, ...rest } = o;
  const s = craft({
    hands: [
      [num('a', 5), num('a', 6), num('a', 7), num('c', 9)],
      [num('d', 1), num('d', 2)],
    ],
    discard: [num('a', 3)],
    activeColor: 'a',
    rules: BLITZ,
    ...rest,
  });
  const seat = s.seats[0];
  if (!seat) throw new Error('no seat 0');
  seat.meter = meter;
  seat.characterId = characterId;
  return s;
}

describe('meter fills (AC-20)', () => {
  it('adds length − 1 for a chain', () => {
    const r = ok(meterState(), {
      type: 'play',
      seat: 0,
      cards: [num('a', 5), num('a', 6), num('a', 7)],
      at: 0,
    });
    expect(r.state.seats[0]?.meter).toBe(2);
    expect(ofType(r.events, 'meterChanged')).toEqual([
      { type: 'meterChanged', at: 0, seat: 0, meter: 2 },
    ]);
    // The fill follows the play, so it runs alongside the flight (spec 0007 AC-10).
    expect(eventTypes(r.events).indexOf('meterChanged')).toBe(
      eventTypes(r.events).indexOf('cardsPlayed') + 1,
    );
  });

  it('adds nothing for a single card', () => {
    const r = ok(meterState(), { type: 'play', seat: 0, cards: [num('a', 5)], at: 0 });
    expect(r.state.seats[0]?.meter).toBe(0);
    expect(eventTypes(r.events)).not.toContain('meterChanged');
  });

  it('adds 1 for answering a stack, on top of the chain', () => {
    const stack = {
      hands: [[act('b', 'draw2'), act('c', 'draw2'), num('c', 9)], [num('d', 1)]],
      discard: [act('a', 'draw2')],
      penalty: 2,
    };
    const single = ok(meterState(stack), {
      type: 'play',
      seat: 0,
      cards: [act('b', 'draw2')],
      at: 0,
    });
    expect(single.state.seats[0]?.meter).toBe(1);
    const set = ok(meterState(stack), {
      type: 'play',
      seat: 0,
      cards: [act('b', 'draw2'), act('c', 'draw2')],
      at: 0,
    });
    expect(set.state.seats[0]?.meter).toBe(2);
  });

  it('caps at meterMax and arms only a seat with a character', () => {
    const chain = {
      type: 'play' as const,
      seat: 0,
      cards: [num('a', 5), num('a', 6), num('a', 7)],
      at: 0,
    };
    const bare = ok(meterState({ meter: 4 }), chain);
    expect(bare.state.seats[0]?.meter).toBe(5);
    expect(eventTypes(bare.events)).not.toContain('powerArmed');
    expect(view(bare.state, 1).seats[0]?.powerArmed).toBe(false);

    const armed = ok(meterState({ meter: 4, characterId: 'test' }), chain);
    expect(armed.state.seats[0]?.meter).toBe(5);
    expect(ofType(armed.events, 'powerArmed')).toEqual([{ type: 'powerArmed', at: 0, seat: 0 }]);
    expect(view(armed.state, 1).seats[0]?.powerArmed).toBe(true);
  });

  it('stays put, with no event, when already full', () => {
    const r = ok(meterState({ meter: 5 }), {
      type: 'play',
      seat: 0,
      cards: [num('a', 5), num('a', 6)],
      at: 0,
    });
    expect(r.state.seats[0]?.meter).toBe(5);
    expect(eventTypes(r.events)).not.toContain('meterChanged');
  });

  it('never fills with the meter off', () => {
    const r = ok(meterState({ rules: { twists: { chains: true } } }), {
      type: 'play',
      seat: 0,
      cards: [num('a', 5), num('a', 6), num('a', 7)],
      at: 0,
    });
    expect(r.state.seats[0]?.meter).toBe(0);
    expect(eventTypes(r.events)).not.toContain('meterChanged');
  });
});

describe('firePower and test.surge (AC-20)', () => {
  const fire = { type: 'firePower' as const, seat: 0, at: 100 };

  it('empties the meter, makes the next seat draw 1, and waits for settle on the same seat', () => {
    const s = meterState({ meter: 5, characterId: 'test' });
    const r = ok(s, fire);
    expect(r.state.seats[0]?.meter).toBe(0);
    expect(r.state.seats[0]?.stats.powersFired).toBe(1);
    expect(r.state.seats[1]?.hand).toHaveLength(3);
    expect(eventTypes(r.events)).toEqual(['meterChanged', 'powerFired', 'cardDrawn']);
    expect(ofType(r.events, 'powerFired')[0]).toMatchObject({ seat: 0, characterId: 'test' });
    expect(ofType(r.events, 'cardDrawn')[0]).toMatchObject({ seat: 1, reason: 'power' });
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
    ok(settled.state, { type: 'play', seat: 0, cards: [num('a', 5)], at: 300 });
  });

  it("cancels the next seat's BLITZ! window when its hand grows", () => {
    const s = meterState({ meter: 5, characterId: 'test', hands: [[num('a', 5)], [num('d', 1)]] });
    s.blitzWindows = [{ seat: 1, deadline: 2000 }];
    const r = ok(s, fire);
    expect(r.state.blitzWindows).toEqual([]);
  });

  it('is offered by legalPlays only with a character and a full meter on your choosing turn', () => {
    expect(legalPlays(view(meterState({ meter: 5, characterId: 'test' }), 0)).canFirePower).toBe(
      true,
    );
    expect(legalPlays(view(meterState({ meter: 5 }), 0)).canFirePower).toBe(false);
    expect(legalPlays(view(meterState({ meter: 4, characterId: 'test' }), 0)).canFirePower).toBe(
      false,
    );
    const drawn = meterState({
      meter: 5,
      characterId: 'test',
      stage: 'drawnDecision',
      drawnCard: num('a', 5),
    });
    expect(legalPlays(view(drawn, 0)).canFirePower).toBe(false);
  });

  it('rejects firing with no character (NO_POWER)', () => {
    rejects(meterState({ meter: 5 }), fire, 'NO_POWER');
  });

  it('rejects firing a meter that is not full (METER_NOT_FULL)', () => {
    rejects(meterState({ meter: 4, characterId: 'test' }), fire, 'METER_NOT_FULL');
  });

  it('rejects firing off turn, while deciding on a drawn card, or before settle', () => {
    const s = meterState({ meter: 5, characterId: 'test' });
    rejects(s, { ...fire, seat: 1 }, 'NOT_YOUR_TURN');
    rejects(
      meterState({ meter: 5, characterId: 'test', stage: 'drawnDecision', drawnCard: num('a', 5) }),
      fire,
      'NOT_DRAWN_CARD',
    );
    rejects(
      meterState({ meter: 5, characterId: 'test', stage: 'awaitingSettle' }),
      fire,
      'NOT_SETTLED',
    );
  });

  it('rejects firing with the meter off (TWIST_DISABLED)', () => {
    rejects(
      meterState({ meter: 5, characterId: 'test', rules: { twists: { chains: true } } }),
      fire,
      'TWIST_DISABLED',
    );
  });
});

describe('builtTwists (spec 0007 AC-3)', () => {
  it('switches on exactly the built twists, and a match accepts them', () => {
    expect(builtTwists()).toEqual({ chains: true, meter: true });
    const rules = resolveRules('classic', { seats: 3, twists: builtTwists() });
    expect(rules.twists).toEqual({
      chains: true,
      meter: true,
      slamIn: false,
      shotClock: false,
      bomb: false,
    });
    expect(() => createMatch({ seed: 7, rules })).not.toThrow();
  });
});
