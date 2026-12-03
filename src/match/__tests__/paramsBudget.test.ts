// Route params (AC-1; spec 0007, AC-5; spec 0008, AC-11) and the presentation budget (AC-9; spec 0007, AC-10).

import { batchDurations, BATCH_CAP_MS, CHAIN_STAGGER_MS, sumDurations } from '../budget';
import type { FilteredEvent } from '../events';
import { parseMatchParams } from '../params';

describe('parseMatchParams (AC-1)', () => {
  it('accepts 2, 3 and 4 seats and falls back to 4', () => {
    expect(parseMatchParams({ seats: '2' })).toEqual({
      seats: 2,
      difficulty: 'normal',
      mode: 'classic',
      character: 'random',
    });
    expect(parseMatchParams({ seats: '3' })).toEqual({
      seats: 3,
      difficulty: 'normal',
      mode: 'classic',
      character: 'random',
    });
    expect(parseMatchParams({ seats: ['2', '4'] })).toEqual({
      seats: 2,
      difficulty: 'normal',
      mode: 'classic',
      character: 'random',
    });
    for (const bad of [undefined, '', '1', '5', '04', '3.0', ' 3', 'four']) {
      expect(parseMatchParams({ seats: bad })).toEqual({
        seats: 4,
        difficulty: 'normal',
        mode: 'classic',
        character: 'random',
      });
    }
  });

  it('keeps a u32 seed and drops anything else', () => {
    expect(parseMatchParams({ seed: '0' })).toEqual({
      seats: 4,
      seed: 0,
      difficulty: 'normal',
      mode: 'classic',
      character: 'random',
    });
    expect(parseMatchParams({ seed: '4294967295' })).toEqual({
      seats: 4,
      seed: 4294967295,
      difficulty: 'normal',
      mode: 'classic',
      character: 'random',
    });
    for (const bad of ['4294967296', '-1', '1.5', '1e3', 'abc', '']) {
      expect(parseMatchParams({ seed: bad })).toEqual({
        seats: 4,
        difficulty: 'normal',
        mode: 'classic',
        character: 'random',
      });
    }
  });

  it('accepts easy, normal and hard and falls back to normal (spec 0005, AC-2)', () => {
    for (const d of ['easy', 'normal', 'hard'] as const) {
      expect(parseMatchParams({ difficulty: d, mode: 'classic' })).toEqual({
        seats: 4,
        difficulty: d,
        mode: 'classic',
        character: 'random',
      });
    }
    expect(parseMatchParams({ difficulty: ['hard', 'easy'] }).difficulty).toBe('hard');
    for (const bad of [undefined, '', 'Hard', 'expert', ' easy']) {
      expect(parseMatchParams({ difficulty: bad }).difficulty).toBe('normal');
    }
  });

  it('accepts classic and blitz and falls back to classic (spec 0007, AC-5)', () => {
    expect(parseMatchParams({ mode: 'blitz' })).toEqual({
      seats: 4,
      difficulty: 'normal',
      mode: 'blitz',
      character: 'random',
    });
    expect(parseMatchParams({ mode: 'classic' }).mode).toBe('classic');
    expect(parseMatchParams({ mode: ['blitz', 'classic'] }).mode).toBe('blitz');
    for (const bad of [undefined, '', 'Blitz', 'turbo', ' blitz']) {
      expect(parseMatchParams({ mode: bad }).mode).toBe('classic');
    }
  });

  it('accepts random and each character id, and falls back to random (spec 0008, AC-11)', () => {
    for (const c of ['random', 'frostbyte', 'ember', 'glitch', 'aegis'] as const) {
      expect(parseMatchParams({ character: c }).character).toBe(c);
    }
    expect(parseMatchParams({ character: ['aegis', 'ember'] }).character).toBe('aegis');
    for (const bad of [undefined, '', 'Frostbyte', 'volt', ' ember', 'test']) {
      expect(parseMatchParams({ character: bad }).character).toBe('random');
    }
  });
});

const at = 0;

describe('batchDurations (AC-9)', () => {
  it('gives an opponent play to your turn 600 ms', () => {
    const events: FilteredEvent[] = [
      { type: 'cardsPlayed', at, seat: 1, cards: [3] },
      { type: 'turnStarted', at, seat: 0, turnCount: 2 },
    ];
    expect(sumDurations(batchDurations(events))).toBe(600);
  });

  it('charges 240 for the first draw and 120 for each more', () => {
    const draw = (card: number | null): FilteredEvent => ({
      type: 'cardDrawn',
      at,
      seat: 1,
      card,
      reason: 'blitzPenalty',
    });
    expect(batchDurations([draw(null), draw(null)])).toEqual([240, 120]);
  });

  it('charges a penalty by cards drawn, with its own draws free', () => {
    const events: FilteredEvent[] = [
      { type: 'cardDrawn', at, seat: 0, card: 1, reason: 'penalty' },
      { type: 'cardDrawn', at, seat: 0, card: 2, reason: 'penalty' },
      { type: 'penaltyTaken', at, seat: 0, amount: 2, drawn: 2 },
    ];
    expect(batchDurations(events)).toEqual([0, 0, 240]);
  });

  it('compresses a batch over the cap to exactly the cap', () => {
    const events: FilteredEvent[] = [
      { type: 'cardsPlayed', at, seat: 1, cards: [3] },
      { type: 'pileReshuffled', at, count: 50 },
      { type: 'matchOver', at, reason: 'out', result: [], stats: [] },
    ];
    const durations = batchDurations(events);
    expect(sumDurations(durations)).toBeCloseTo(BATCH_CAP_MS);
    expect(durations[0]! / durations[1]!).toBeCloseTo(360 / 500);
  });
});

describe('chain flight budget (spec 0007, AC-10)', () => {
  function played(n: number): FilteredEvent {
    return {
      type: 'cardsPlayed',
      seat: 0,
      cards: Array.from({ length: n }, (_, i) => i),
      at: 0,
    } as unknown as FilteredEvent;
  }

  it('budgets 360 + 90 per extra card', () => {
    expect(CHAIN_STAGGER_MS).toBe(90);
    expect(batchDurations([played(1)])).toEqual([360]);
    expect(batchDurations([played(2)])).toEqual([450]);
    expect(batchDurations([played(4)])).toEqual([630]);
  });

  it('adds nothing for meterChanged and leaves other events alone', () => {
    const meter = { type: 'meterChanged', seat: 0, meter: 2, at: 0 } as unknown as FilteredEvent;
    const turn = { type: 'turnStarted', seat: 1, at: 0 } as unknown as FilteredEvent;
    expect(batchDurations([played(3), meter, turn])).toEqual([540, 0, 240]);
  });

  it('still compresses the whole batch to the cap', () => {
    const big = [played(9), played(9), played(9)];
    const durations = batchDurations(big);
    expect(sumDurations(durations)).toBeCloseTo(BATCH_CAP_MS);
    expect(durations[0]).toBeCloseTo(BATCH_CAP_MS / 3);
  });
});
