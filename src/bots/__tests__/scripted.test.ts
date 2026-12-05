// Scripted bots (spec 0013 AC-2): each turn kind, the used up fallback and determinism.

import { apply, createMatch, resolveRules, seedRng, view } from '@/engine';
import type { MatchState, Move, PlayerView } from '@/engine';

import { scriptedPolicy, type ScriptedTurn } from '../scripted';

// Ids from the fixed table: color a numbers 0..17 (face f, copy c → (f − 1) × 2 + c), color b
// 18..35, Wild 96.
const a = (face: number, copy = 0) => (face - 1) * 2 + copy;
const b = (face: number, copy = 0) => 18 + (face - 1) * 2 + copy;

function table(drawTop: number[] = [b(9)]): MatchState {
  return createMatch({
    seed: 9,
    rules: resolveRules('classic', { seats: 2, twists: { meter: true, chains: true } }),
    characters: [null, 'frostbyte'],
    deal: {
      hands: [
        [b(2), b(3)],
        [a(3), a(4), 96],
      ],
      start: a(1),
      drawTop,
      first: 1,
      meters: [0, 5],
    },
  }).state;
}

function step(state: MatchState, move: Move): MatchState {
  const r = apply(state, move);
  if (!r.ok) throw new Error(`${move.type} rejected: ${r.error}`);
  return r.state;
}

const settled = (s: MatchState) => step(s, { type: 'settle', at: s.now });
const v1 = (s: MatchState): PlayerView => view(s, 1);
const rng = () => seedRng(1);

describe('scriptedPolicy (spec 0013 AC-2)', () => {
  it('plays the listed cards with color and blitz', () => {
    const p = scriptedPolicy([{ play: [96], color: 'c', blitz: true }]);
    expect(p(v1(settled(table())), rng())).toEqual({
      type: 'play',
      seat: 1,
      cards: [96],
      color: 'c',
      blitz: true,
    });
  });

  it('draws, then takes the next entry in the drawn decision', () => {
    const turns: ScriptedTurn[] = [{ draw: true }, { play: [a(5)] }];
    const p = scriptedPolicy(turns);
    let s = settled(table([a(5)]));
    const first = p(v1(s), rng());
    expect(first).toEqual({ type: 'draw', seat: 1 });
    s = settled(step(s, { ...(first as { type: 'draw'; seat: number }), at: 10 }));
    expect(s.turn.stage).toBe('drawnDecision');
    expect(p(v1(s), rng())).toEqual({ type: 'play', seat: 1, cards: [a(5)] });
  });

  it('draws and keeps in one entry', () => {
    const p = scriptedPolicy([{ draw: true, keep: true }, { play: [a(3)] }]);
    let s = settled(table([a(5)]));
    expect(p(v1(s), rng())).toEqual({ type: 'draw', seat: 1 });
    s = settled(step(s, { type: 'draw', seat: 1, at: 10 }));
    expect(p(v1(s), rng())).toEqual({ type: 'keep', seat: 1 });
    // The keep used no entry: the next decision takes the play.
    expect(p(v1(s), rng())).toEqual({ type: 'play', seat: 1, cards: [a(3)] });
  });

  it('a keep entry whose drawn card did not play moves straight on', () => {
    const p = scriptedPolicy([{ draw: true, keep: true }, { play: [a(3)] }]);
    const s = settled(table([b(9)]));
    expect(p(v1(s), rng())).toEqual({ type: 'draw', seat: 1 });
    // Asked again in `choose` (a later turn): the pending keep is dropped.
    expect(p(v1(s), rng())).toEqual({ type: 'play', seat: 1, cards: [a(3)] });
  });

  it('fires with and without args', () => {
    const p = scriptedPolicy([{ fire: { target: 0 } }, { fire: null }]);
    const v = v1(settled(table()));
    expect(p(v, rng())).toEqual({ type: 'firePower', seat: 1, args: { target: 0 } });
    expect(p(v, rng())).toEqual({ type: 'firePower', seat: 1 });
  });

  it('waits with null', () => {
    const p = scriptedPolicy([{ wait: true }]);
    expect(p(v1(settled(table())), rng())).toBeNull();
  });

  it('falls back to the first legal play, then a draw, and reports once', () => {
    const out = jest.fn();
    const p = scriptedPolicy([], out);
    const v = v1(settled(table()));
    expect(p(v, rng())).toEqual({ type: 'play', seat: 1, cards: [a(3)] });
    expect(p(v, rng())).toEqual({ type: 'play', seat: 1, cards: [a(3)] });
    expect(out).toHaveBeenCalledTimes(1);
    expect(out).toHaveBeenCalledWith(1);

    const none = createMatch({
      seed: 9,
      rules: resolveRules('classic', { seats: 2 }),
      deal: { hands: [[a(2)], [b(5)]], start: a(1), drawTop: [], first: 1 },
    }).state;
    expect(scriptedPolicy([])(v1(settled(none)), rng())).toEqual({ type: 'draw', seat: 1 });
  });

  it('is deterministic: two policies from the same list agree', () => {
    const turns: ScriptedTurn[] = [{ play: [a(3)] }, { wait: true }, { draw: true }];
    const p = scriptedPolicy(turns);
    const q = scriptedPolicy(turns);
    const v = v1(settled(table()));
    for (let i = 0; i < 4; i++) expect(p(v, rng())).toEqual(q(v, rng()));
  });

  it('keeps one counter per seat', () => {
    const p = scriptedPolicy([{ play: [a(3)] }, { wait: true }]);
    const s = settled(table());
    expect(p(v1(s), rng())).toEqual({ type: 'play', seat: 1, cards: [a(3)] });
    expect(p(view(s, 0), rng())).toEqual({ type: 'play', seat: 0, cards: [a(3)] });
  });
});
