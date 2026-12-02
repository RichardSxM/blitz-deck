import { cardOf } from '../cards';
import { createMatch } from '../create';
import { resolveRules } from '../ruleset';
import { ENGINE_VERSION } from '../version';
import { allCards, eventTypes } from './support/fixtures';

const classic = (seats: 2 | 3 | 4) => resolveRules('classic', { seats });

describe('createMatch (AC-1)', () => {
  it.each([2, 3, 4] as const)('deals 7 cards to each of %i seats and keeps all 104 cards', (n) => {
    const { state } = createMatch({ seed: 123, rules: classic(n) });
    expect(state.seats).toHaveLength(n);
    for (const seat of state.seats) expect(seat.hand).toHaveLength(7);
    expect(state.discard).toHaveLength(1);
    expect(allCards(state)).toEqual(Array.from({ length: 104 }, (_, i) => i));
  });

  it('starts on a number card and takes the color from it', () => {
    for (let seed = 0; seed < 200; seed++) {
      const { state } = createMatch({ seed, rules: classic(4) });
      const start = cardOf(state.discard[0] as number);
      expect(typeof start.face).toBe('number');
      expect(state.activeColor).toBe(start.color);
    }
  });

  it('returns flipped non numbers to the draw pile', () => {
    let found = false;
    for (let seed = 0; seed < 500 && !found; seed++) {
      const { state, events } = createMatch({ seed, rules: classic(4) });
      const flip = events.find((e) => e.type === 'startCardFlipped');
      if (flip?.type === 'startCardFlipped' && flip.returned > 0) {
        found = true;
        expect(state.discard).toHaveLength(1);
        expect(state.drawPile).toHaveLength(104 - 28 - 1);
      }
    }
    expect(found).toBe(true);
  });

  it('waits for the deal to settle at time 0', () => {
    const { state, events } = createMatch({ seed: 5, rules: classic(3) });
    expect(state.now).toBe(0);
    expect(state.phase).toBe('playing');
    expect(state.turn).toEqual({
      stage: 'awaitingSettle',
      after: 'choose',
      drawnCard: null,
      deadline: null,
    });
    expect(state.turnCount).toBe(1);
    expect(state.engineVersion).toBe(ENGINE_VERSION);
    expect(eventTypes(events)).toEqual([
      'matchCreated',
      'dealt',
      'startCardFlipped',
      'turnStarted',
    ]);
    expect(events.every((e) => e.at === 0)).toBe(true);
  });

  it('leaves every twist field empty (twist seams)', () => {
    const { state } = createMatch({ seed: 5, rules: classic(4) });
    expect(state.slamWindow).toBeNull();
    expect(state.heldMove).toBeNull();
    expect(state.bomb).toBeNull();
    expect(state.blitzWindows).toEqual([]);
    expect(state.penalty).toBeNull();
    for (const seat of state.seats) {
      expect(seat.meter).toBe(0);
      expect(seat.characterId).toBeNull();
      expect(Object.values(seat.stats).every((v) => v === 0)).toBe(true);
    }
  });

  it('is deterministic for the same setup and seed (AC-1, AC-3)', () => {
    const a = createMatch({ seed: 99, rules: classic(4) });
    const b = createMatch({ seed: 99, rules: classic(4) });
    expect(a).toEqual(b);
    const c = createMatch({ seed: 100, rules: classic(4) });
    expect(c.state.seats[0]?.hand).not.toEqual(a.state.seats[0]?.hand);
  });

  it('picks the first seat from the seed, across all seats', () => {
    const firsts = new Set<number>();
    for (let seed = 0; seed < 100; seed++)
      firsts.add(createMatch({ seed, rules: classic(4) }).state.current);
    expect(firsts).toEqual(new Set([0, 1, 2, 3]));
  });

  it('stores characters per seat', () => {
    const { state } = createMatch({
      seed: 1,
      rules: classic(2),
      characters: ['volt', null],
    });
    expect(state.seats.map((s) => s.characterId)).toEqual(['volt', null]);
  });

  it('throws on an invalid setup (a programmer error)', () => {
    expect(() => createMatch({ seed: -1, rules: classic(2) })).toThrow(RangeError);
    expect(() => createMatch({ seed: 1.5, rules: classic(2) })).toThrow(RangeError);
    expect(() => createMatch({ seed: 1, rules: { ...classic(2), seats: 5 as 4 } })).toThrow(
      RangeError,
    );
    expect(() => createMatch({ seed: 1, rules: classic(2), characters: [null] })).toThrow(
      RangeError,
    );
  });

  it('refuses twists whose rules are not built yet', () => {
    expect(() => createMatch({ seed: 1, rules: resolveRules('blitz') })).toThrow(/not built yet/);
    expect(() =>
      createMatch({ seed: 1, rules: resolveRules('classic', { twists: { bomb: true } }) }),
    ).toThrow(/bomb \(#12, AC-24\)/);
  });
});
