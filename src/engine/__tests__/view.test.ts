// The read side: view (AC-14), legalPlays and chainNext (AC-18).

import { chainNext, legalPlays, view } from '../view';
import { act, craft, num, ok, wild, wild4 } from './support/fixtures';

const table = () =>
  craft({
    hands: [
      [num('a', 5), num('b', 3), num('c', 7), wild(), act('a', 'draw2')],
      [num('d', 1), num('d', 2)],
      [num('b', 9)],
    ],
    discard: [num('b', 6), num('a', 3)],
    drawPile: [num('c', 1), num('a', 9)],
    activeColor: 'a',
  });

describe('view (AC-14)', () => {
  it('shows a seat its own hand and only counts for the others', () => {
    const v = view(table(), 1);
    expect(v.seat).toBe(1);
    expect(v.hand).toEqual([num('d', 1), num('d', 2)]);
    expect(v.seats.map((s) => s.handCount)).toEqual([5, 2, 1]);
    expect(v.topCard).toBe(num('a', 3));
    expect(v.drawCount).toBe(2);
    expect(v.discardCount).toBe(2);
    expect(v.turn).toEqual({ stage: 'choose', deadline: null });
    expect(Object.keys(v)).not.toEqual(expect.arrayContaining(['rng']));
    expect(v).not.toHaveProperty('drawPile');
    expect(v).not.toHaveProperty('rng');
  });

  it('shows the drawn card only to the drawing seat', () => {
    const drawn = ok(table(), { type: 'draw', seat: 0, at: 0 }).state;
    expect(drawn.turn.drawnCard).toBe(num('a', 9));
    expect(view(drawn, 0).drawnCard).toBe(num('a', 9));
    expect(view(drawn, 1).drawnCard).toBeNull();
    expect(view(drawn, 2).drawnCard).toBeNull();
  });

  it('returns copies, so changing a view never changes the state', () => {
    const s = table();
    const before = JSON.stringify(s);
    const v = view(s, 0);
    v.hand.push(99);
    v.seats[0]!.handCount = 0;
    v.rules.twists.bomb = true;
    expect(JSON.stringify(s)).toBe(before);
  });

  it('throws for a seat that does not exist', () => {
    expect(() => view(table(), 5)).toThrow(RangeError);
  });
});

describe('legalPlays (AC-18)', () => {
  it('lists the playable cards for the seat to act', () => {
    const legal = legalPlays(view(table(), 0));
    expect(legal.playable).toEqual([num('a', 5), num('b', 3), wild(), act('a', 'draw2')]);
    expect(legal).toMatchObject({
      canDraw: true,
      canKeep: false,
      slammable: null,
      canFirePower: false,
      powerTargets: [],
      powerCards: [],
      fireBlock: null,
    });
  });

  it('gives other seats only the BLITZ! call', () => {
    expect(legalPlays(view(table(), 1))).toEqual({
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
    expect(legalPlays(view(table(), 2)).canCallBlitz).toBe(true);
  });

  it('offers nothing while the turn waits for settle', () => {
    const waiting = ok(table(), { type: 'play', seat: 0, cards: [num('a', 5)], at: 0 }).state;
    expect(legalPlays(view(waiting, 1))).toMatchObject({ playable: [], canDraw: false });
  });

  it('offers the drawn card or keep while deciding', () => {
    const deciding = ok(ok(table(), { type: 'draw', seat: 0, at: 0 }).state, {
      type: 'settle',
      at: 0,
    }).state;
    expect(legalPlays(view(deciding, 0))).toMatchObject({
      playable: [num('a', 9)],
      canKeep: true,
      canDraw: false,
    });
  });

  it('offers only answers under a penalty, and draw to take it', () => {
    const s = craft({
      hands: [
        [act('b', 'draw2'), wild4(), wild(), num('a', 1)],
        [num('d', 1), num('d', 2)],
      ],
      discard: [num('a', 3), act('a', 'draw2')],
      penalty: 2,
    });
    expect(legalPlays(view(s, 0))).toMatchObject({
      playable: [act('b', 'draw2'), wild4()],
      canDraw: true,
    });
  });

  it('offers nothing once the match is over', () => {
    const over = ok(table(), { type: 'tick', at: 1_800_000 }).state;
    expect(legalPlays(view(over, 0)).playable).toEqual([]);
    expect(legalPlays(view(over, 2)).canCallBlitz).toBe(false);
  });
});

describe('chainNext (single cards while chains are off)', () => {
  it('starts with the playable cards and never extends', () => {
    const v = view(table(), 0);
    expect(chainNext(v, [])).toEqual(legalPlays(v).playable);
    expect(chainNext(v, [num('a', 5)])).toEqual([]);
  });
});
