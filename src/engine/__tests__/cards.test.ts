import { CARD_COUNT, cardOf, deckFor, handPoints } from '../cards';
import { resolveRules } from '../ruleset';
import { act, num, wild, wild4 } from './support/fixtures';

describe('card table', () => {
  it('has 72 numbers, 24 colored actions, 4 Wild, 4 Wild +4 and 2 Bombs', () => {
    const cards = Array.from({ length: CARD_COUNT }, (_, id) => cardOf(id));
    const count = (pred: (c: (typeof cards)[number]) => boolean) => cards.filter(pred).length;
    expect(count((c) => typeof c.face === 'number')).toBe(72);
    expect(count((c) => ['skip', 'reverse', 'draw2'].includes(c.face as string))).toBe(24);
    expect(count((c) => c.face === 'wild')).toBe(4);
    expect(count((c) => c.face === 'wild4')).toBe(4);
    expect(count((c) => c.face === 'bomb')).toBe(2);
    cards.forEach((c, id) => expect(c.id).toBe(id));
  });

  it('follows the id formulas', () => {
    expect(cardOf(num('a', 1, 0))).toMatchObject({ id: 0, color: 'a', face: 1, points: 1 });
    expect(cardOf(num('d', 9, 1))).toMatchObject({ id: 71, color: 'd', face: 9, points: 9 });
    expect(cardOf(num('b', 5, 1))).toMatchObject({ id: 27, color: 'b', face: 5 });
    expect(cardOf(act('a', 'skip'))).toMatchObject({
      id: 72,
      color: 'a',
      face: 'skip',
      points: 10,
    });
    expect(cardOf(act('c', 'draw2', 1))).toMatchObject({ id: 89, color: 'c', face: 'draw2' });
    expect(cardOf(act('d', 'draw2', 1))).toMatchObject({ id: 95, color: 'd', face: 'draw2' });
    expect(cardOf(wild(0))).toMatchObject({ id: 96, color: null, face: 'wild', points: 20 });
    expect(cardOf(wild4(3))).toMatchObject({ id: 103, color: null, face: 'wild4', points: 20 });
    expect(cardOf(104)).toMatchObject({ color: null, face: 'bomb', points: 20 });
  });

  it('throws on an unknown id', () => {
    expect(() => cardOf(106)).toThrow(RangeError);
    expect(() => cardOf(-1)).toThrow(RangeError);
  });

  it('builds 104 cards for classic and 106 with the bomb twist', () => {
    expect(deckFor(resolveRules('classic'))).toHaveLength(104);
    expect(deckFor(resolveRules('classic', { twists: { bomb: true } }))).toHaveLength(106);
  });

  it('scores hand points', () => {
    expect(handPoints([num('a', 7), act('b', 'skip'), wild(), wild4()])).toBe(7 + 10 + 20 + 20);
    expect(handPoints([])).toBe(0);
  });
});

describe('resolveRules (AC-16)', () => {
  it('classic has every twist off, blitz every twist on', () => {
    expect(Object.values(resolveRules('classic').twists).every((on) => !on)).toBe(true);
    expect(Object.values(resolveRules('blitz').twists).every((on) => on)).toBe(true);
  });

  it('carries the spec defaults', () => {
    expect(resolveRules('classic')).toMatchObject({
      handSize: 7,
      turnMs: 6000,
      drawDecisionMs: 3000,
      slamWindowMs: 1200,
      blitzCallMs: 2000,
      blitzPenalty: 2,
      fuseMinMs: 15000,
      fuseMaxMs: 25000,
      meterMax: 5,
      matchCapMs: 1_800_000,
      turnCap: 2000,
      maxSettleMs: 5000,
    });
  });

  it('merges overrides, twists one by one', () => {
    const rules = resolveRules('blitz', { seats: 2, twists: { bomb: false } });
    expect(rules.seats).toBe(2);
    expect(rules.twists).toEqual({
      chains: true,
      meter: true,
      slamIn: true,
      shotClock: true,
      bomb: false,
    });
  });
});
