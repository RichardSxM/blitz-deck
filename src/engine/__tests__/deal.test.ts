// Exact deals for the tutorial (spec 0013 AC-1): validation, pile order, meters,
// conservation, event order and determinism.

import { apply } from '../apply';
import { createMatch } from '../create';
import { resolveRules } from '../ruleset';
import type { Deal, Setup } from '../types';
import { allCards, eventTypes, num, wild } from './support/fixtures';

const classic2 = resolveRules('classic', { seats: 2 });
const meter2 = resolveRules('classic', { seats: 2, twists: { chains: true, meter: true } });

const baseDeal = (): Deal => ({
  hands: [
    [num('a', 3), num('a', 4), wild()],
    [num('b', 2), num('c', 7)],
  ],
  start: num('a', 1),
  drawTop: [num('d', 9), num('d', 8)],
  first: 1,
});

const setupWith = (deal: Deal, extra: Partial<Setup> = {}): Setup => ({
  seed: 42,
  rules: classic2,
  deal,
  ...extra,
});

describe('createMatch with a deal (spec 0013 AC-1)', () => {
  it('places the hands, the start card and the first seat exactly', () => {
    const deal = baseDeal();
    const { state } = createMatch(setupWith(deal));
    expect(state.seats.map((s) => s.hand)).toEqual(deal.hands);
    expect(state.discard).toEqual([deal.start]);
    expect(state.activeColor).toBe('a');
    expect(state.current).toBe(1);
    expect(state.turnCount).toBe(1);
  });

  it('draws drawTop first, in order, then the shuffled rest', () => {
    const { state } = createMatch(setupWith(baseDeal()));
    const pile = state.drawPile;
    expect(pile[pile.length - 1]).toBe(num('d', 9));
    expect(pile[pile.length - 2]).toBe(num('d', 8));
    // Settle, then seat 1 draws: the first drawTop card reaches its hand.
    const settled = apply(state, { type: 'settle', at: 0 });
    if (!settled.ok) throw new Error(settled.error);
    const drawn = apply(settled.state, { type: 'draw', seat: 1, at: 10 });
    if (!drawn.ok) throw new Error(drawn.error);
    expect(drawn.state.seats[1]?.hand).toContain(num('d', 9));
  });

  it('keeps every card exactly once', () => {
    const { state } = createMatch(setupWith(baseDeal()));
    expect(allCards(state)).toEqual(Array.from({ length: 104 }, (_, i) => i));
    const bomb = resolveRules('classic', { seats: 2, twists: { bomb: true } });
    const withBomb = createMatch(setupWith({ ...baseDeal(), drawTop: [104] }, { rules: bomb }));
    expect(allCards(withBomb.state)).toEqual(Array.from({ length: 106 }, (_, i) => i));
  });

  it('emits the normal setup events with nothing returned', () => {
    const { events } = createMatch(setupWith(baseDeal()));
    expect(eventTypes(events)).toEqual([
      'matchCreated',
      'dealt',
      'startCardFlipped',
      'turnStarted',
    ]);
    expect(events[1]).toMatchObject({ handCounts: [3, 2] });
    expect(events[2]).toMatchObject({ card: num('a', 1), returned: 0 });
    expect(events[3]).toMatchObject({ seat: 1, turnCount: 1 });
  });

  it('sets meters with no meter events', () => {
    const { state, events } = createMatch(
      setupWith(
        { ...baseDeal(), meters: [5, 2] },
        { rules: meter2, characters: ['frostbyte', null] },
      ),
    );
    expect(state.seats.map((s) => s.meter)).toEqual([5, 2]);
    expect(events.some((e) => e.type === 'meterChanged' || e.type === 'powerArmed')).toBe(false);
  });

  it('builds the same state from the same seed, and a different rest from another', () => {
    const a = createMatch(setupWith(baseDeal()));
    const b = createMatch(setupWith(baseDeal()));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const c = createMatch(setupWith(baseDeal(), { seed: 43 }));
    expect(c.state.drawPile).not.toEqual(a.state.drawPile);
  });

  it('ignores handSize with a deal', () => {
    const rules = resolveRules('classic', { seats: 2, handSize: 40 });
    expect(() => createMatch(setupWith(baseDeal(), { rules }))).not.toThrow();
  });

  it('leaves createMatch unchanged without a deal', () => {
    const plain = createMatch({ seed: 7, rules: classic2 });
    const again = createMatch({ seed: 7, rules: classic2, deal: undefined });
    expect(JSON.stringify(again)).toBe(JSON.stringify(plain));
  });

  describe('validation', () => {
    const bad: [string, () => Setup][] = [
      ['a hand count other than one per seat', () => setupWith({ ...baseDeal(), hands: [[1]] })],
      ['an empty hand', () => setupWith({ ...baseDeal(), hands: [[num('a', 3)], []] })],
      [
        'a hand over 20 cards',
        () =>
          setupWith({
            ...baseDeal(),
            hands: [Array.from({ length: 21 }, (_, i) => 36 + i), [num('b', 2)]],
          }),
      ],
      ['an id outside the deck', () => setupWith({ ...baseDeal(), drawTop: [104] })],
      ['a duplicate id', () => setupWith({ ...baseDeal(), drawTop: [num('a', 3)] })],
      ['a non number start', () => setupWith({ ...baseDeal(), start: wild(1) })],
      ['a first seat out of range', () => setupWith({ ...baseDeal(), first: 2 })],
      [
        'a deal that empties the deck',
        () =>
          setupWith({
            ...baseDeal(),
            drawTop: Array.from({ length: 104 }, (_, i) => i).filter(
              (id) =>
                ![num('a', 3), num('a', 4), wild(), num('b', 2), num('c', 7), num('a', 1)].includes(
                  id,
                ),
            ),
          }),
      ],
      ['meters without the meter twist', () => setupWith({ ...baseDeal(), meters: [1, 1] })],
      [
        'a meter over the max',
        () => setupWith({ ...baseDeal(), meters: [6, 0] }, { rules: meter2 }),
      ],
      [
        'a full meter with no character',
        () => setupWith({ ...baseDeal(), meters: [5, 0] }, { rules: meter2 }),
      ],
      [
        'a meter list of the wrong length',
        () => setupWith({ ...baseDeal(), meters: [1] }, { rules: meter2 }),
      ],
    ];
    it.each(bad)('throws a RangeError on %s', (_name, make) => {
      expect(() => createMatch(make())).toThrow(RangeError);
    });
  });
});
