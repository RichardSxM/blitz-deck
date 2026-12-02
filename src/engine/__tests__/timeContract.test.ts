// The time contract (AC-13), error results (AC-12) and twist gating (AC-16).

import { apply } from '../apply';
import { createMatch } from '../create';
import { nextDeadline } from '../deadline';
import { resolveRules } from '../ruleset';
import type { Move } from '../types';
import { craft, num, ok, rejects } from './support/fixtures';

const CAP = 1_800_000;
const base = () =>
  craft({
    hands: [
      [num('a', 5), num('b', 6), num('c', 7)],
      [num('a', 8), num('b', 9), num('c', 2)],
    ],
    discard: [num('a', 3)],
    now: 1000,
  });

describe('time contract (AC-13)', () => {
  it('rejects a move stamped before now (STALE_TIME)', () => {
    rejects(base(), { type: 'play', seat: 0, cards: [num('a', 5)], at: 999 }, 'STALE_TIME');
    rejects(base(), { type: 'draw', seat: 0, at: Number.NaN }, 'STALE_TIME');
  });

  it('accepts a move stamped exactly at now and keeps now monotonic', () => {
    const r = ok(base(), { type: 'draw', seat: 0, at: 1000 });
    expect(r.state.now).toBe(1000);
    const r2 = ok(base(), { type: 'draw', seat: 0, at: 4321 });
    expect(r2.state.now).toBe(4321);
  });

  it('rejects any move at or past the next deadline until the tick (DEADLINE_PENDING)', () => {
    rejects(base(), { type: 'draw', seat: 0, at: CAP }, 'DEADLINE_PENDING');
    rejects(base(), { type: 'callBlitz', seat: 0, at: CAP + 1 }, 'DEADLINE_PENDING');
    ok(base(), { type: 'draw', seat: 0, at: CAP - 1 });
  });

  it('accepts a tick only at exactly nextDeadline (BAD_TICK)', () => {
    const s = base();
    expect(nextDeadline(s)).toBe(CAP);
    rejects(s, { type: 'tick', at: CAP - 1 }, 'BAD_TICK');
    rejects(s, { type: 'tick', at: CAP + 1 }, 'BAD_TICK');
    const r = ok(s, { type: 'tick', at: CAP });
    expect(r.state.now).toBe(CAP);
  });

  it('rejects moves while waiting for settle, except callBlitz and tick (NOT_SETTLED)', () => {
    const s = craft({
      hands: [[num('a', 5)], [num('a', 8), num('b', 9)]],
      discard: [num('a', 3)],
      stage: 'awaitingSettle',
    });
    rejects(s, { type: 'play', seat: 0, cards: [num('a', 5)], at: 10 }, 'NOT_SETTLED');
    rejects(s, { type: 'draw', seat: 0, at: 10 }, 'NOT_SETTLED');
    rejects(s, { type: 'keep', seat: 0, at: 10 }, 'NOT_SETTLED');
    ok(s, { type: 'callBlitz', seat: 0, at: 10 });
    ok(s, { type: 'tick', at: CAP });
  });

  it('settles a waiting turn, and rejects a settle with nothing waiting (NOTHING_TO_SETTLE)', () => {
    const { state } = createMatch({ seed: 3, rules: resolveRules('classic', { seats: 2 }) });
    const r = ok(state, { type: 'settle', at: 0 });
    expect(r.state.turn.stage).toBe('choose');
    expect(r.state.turn.deadline).toBeNull();
    rejects(r.state, { type: 'settle', at: 0 }, 'NOTHING_TO_SETTLE');
  });

  it('rejects a settle stamped more than maxSettleMs after now (SETTLE_TOO_LATE)', () => {
    const { state } = createMatch({ seed: 3, rules: resolveRules('classic', { seats: 2 }) });
    rejects(state, { type: 'settle', at: 5001 }, 'SETTLE_TOO_LATE');
    ok(state, { type: 'settle', at: 5000 });
  });

  it('ends the match at the 30 minute cap and ranks every seat (AC-11)', () => {
    const r = ok(base(), { type: 'tick', at: CAP });
    expect(r.state.phase).toBe('over');
    const over = r.events.find((e) => e.type === 'matchOver');
    expect(over).toMatchObject({ reason: 'matchCap' });
    expect(r.state.result?.map((p) => p.place)).toEqual([1, 2]);
    expect(nextDeadline(r.state)).toBeNull();
  });
});

describe('errors (AC-12)', () => {
  it('rejects every move once the match is over (MATCH_OVER)', () => {
    const over = ok(base(), { type: 'tick', at: CAP }).state;
    const moves: Move[] = [
      { type: 'draw', seat: 0, at: CAP },
      { type: 'settle', at: CAP },
      { type: 'tick', at: CAP },
      { type: 'callBlitz', seat: 0, at: CAP },
    ];
    for (const m of moves) rejects(over, m, 'MATCH_OVER');
  });

  it('never throws for a player mistake', () => {
    const s = base();
    expect(() => apply(s, { type: 'play', seat: 7, cards: [9999], at: 1000 })).not.toThrow();
    expect(() => apply(s, { type: 'callBlitz', seat: -1, at: 1000 })).not.toThrow();
  });

  it('throws on a malformed move object (a runner bug)', () => {
    expect(() => apply(base(), { type: 'nope', at: 1 } as unknown as Move)).toThrow(TypeError);
  });
});

describe('twist gating (AC-16)', () => {
  it('rejects twist moves with every twist off (TWIST_DISABLED)', () => {
    const s = base();
    rejects(s, { type: 'slam', seat: 1, card: num('a', 3), at: 1000 }, 'TWIST_DISABLED');
    rejects(s, { type: 'firePower', seat: 0, at: 1000 }, 'TWIST_DISABLED');
    rejects(
      s,
      { type: 'play', seat: 0, cards: [num('a', 5), num('b', 6)], at: 1000 },
      'TWIST_DISABLED',
    );
  });
});
