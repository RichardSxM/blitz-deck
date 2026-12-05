// The Blitz Meter (spec 0002 AC-20; spec 0007 AC-1): fills, the cap, arming, and
// `builtTwists()`. Firing and the powers are in `powers.test.ts` (spec 0008).

import { createMatch } from '../create';
import { resolveRules } from '../ruleset';
import { builtTwists } from '../rules/twists';
import type { CharacterId, EngineEvent, MatchState } from '../types';
import { view } from '../view';
import { act, craft, eventTypes, num, ok, type CraftOptions } from './support/fixtures';

const BLITZ = { twists: { chains: true, meter: true } };

const ofType = <T extends EngineEvent['type']>(events: EngineEvent[], type: T) =>
  events.filter((e): e is Extract<EngineEvent, { type: T }> => e.type === type);

function meterState(
  o: Partial<CraftOptions> & { meter?: number; characterId?: CharacterId | null } = {},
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

    const armed = ok(meterState({ meter: 4, characterId: 'frostbyte' }), chain);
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

describe('builtTwists (spec 0007 AC-3)', () => {
  it('switches on exactly the built twists, and a match accepts them', () => {
    // #10 built Slam-In (spec 0009 AC-1), #11 the Shot Clock (spec 0010 AC-1) and #12 the
    // bomb (spec 0011 AC-1), so Blitz gains them on its own.
    expect(builtTwists()).toEqual({
      chains: true,
      meter: true,
      slamIn: true,
      shotClock: true,
      bomb: true,
    });
    const rules = resolveRules('classic', { seats: 3, twists: builtTwists() });
    expect(rules.twists).toEqual({
      chains: true,
      meter: true,
      slamIn: true,
      shotClock: true,
      bomb: true,
    });
    expect(() => createMatch({ seed: 7, rules })).not.toThrow();
  });
});
