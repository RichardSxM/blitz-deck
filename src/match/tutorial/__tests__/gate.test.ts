// Spec 0013 AC-6: the gated runner forwards only what the current step allows, shakes a blocked
// card, draw or power, reports every block for the nudge, blocks silently under a panel, never
// restarts, and passes the session methods straight through.
import type { CardId } from '@/engine';
import type { MatchRunner, ShakeTarget } from '@/match/runner';

import { gateRunner, type GateControl, type GateInput } from '../gate';
import type { Allow } from '../types';

const A = 10 as CardId;
const B = 11 as CardId;
const C = 12 as CardId;

function fakeRunner() {
  const runnerShakes = new Set<(t: ShakeTarget) => void>();
  const runner = {
    start: jest.fn(),
    tapCard: jest.fn(),
    playChain: jest.fn(),
    chooseColor: jest.fn(),
    cancelColor: jest.fn(),
    tapDraw: jest.fn(),
    keep: jest.fn(),
    slam: jest.fn(),
    tapBlitz: jest.fn(),
    markBombWarned: jest.fn(),
    firePower: jest.fn(),
    pause: jest.fn(),
    resume: jest.fn(),
    hold: jest.fn(),
    restart: jest.fn(),
    dispose: jest.fn(),
    subscribe: jest.fn(() => () => undefined),
    onShake: jest.fn((fn: (t: ShakeTarget) => void) => {
      runnerShakes.add(fn);
      return () => runnerShakes.delete(fn);
    }),
    peek: jest.fn(() => null),
    setPeek: jest.fn(),
  };
  const shakeFromRunner = (t: ShakeTarget) => runnerShakes.forEach((fn) => fn(t));
  return { runner, shakeFromRunner };
}

function setup(allow: Allow | 'silent') {
  const { runner, shakeFromRunner } = fakeRunner();
  const passed: GateInput[] = [];
  const blocked: GateInput[] = [];
  const control: GateControl = {
    allow: () => current,
    passed: (i) => passed.push(i),
    blocked: (i) => blocked.push(i),
  };
  let current = allow;
  const gated = gateRunner(runner as unknown as MatchRunner, control);
  const shakes: ShakeTarget[] = [];
  const off = gated.onShake((t) => shakes.push(t));
  return {
    runner,
    gated,
    passed,
    blocked,
    shakes,
    off,
    shakeFromRunner,
    setAllow: (a: Allow | 'silent') => (current = a),
  };
}

describe('gateRunner (spec 0013 AC-6)', () => {
  describe('passes an allowed input to the runner and reports it', () => {
    it.each<
      [
        string,
        Allow,
        (g: MatchRunner) => void,
        keyof ReturnType<typeof fakeRunner>['runner'],
        GateInput,
      ]
    >([
      ['a card in the list', { cards: [A] }, (g) => g.tapCard(A, 5), 'tapCard', 'card'],
      [
        'a chain as a set',
        { chain: [A, B, C] },
        (g) => g.playChain([C, A, B], 5),
        'playChain',
        'chain',
      ],
      [
        'an allowed color',
        { colors: ['a', 'b'] },
        (g) => g.chooseColor('b', 5),
        'chooseColor',
        'color',
      ],
      ['cancel', { cancel: true }, (g) => g.cancelColor(), 'cancelColor', 'cancel'],
      ['draw', { draw: true }, (g) => g.tapDraw(5), 'tapDraw', 'draw'],
      ['keep', { keep: true }, (g) => g.keep(5), 'keep', 'keep'],
      ['the Slam action', { slam: true }, (g) => g.slam(), 'slam', 'slam'],
      ['BLITZ!', { blitz: true }, (g) => g.tapBlitz(5), 'tapBlitz', 'blitz'],
      [
        'a power aimed at the right seat',
        { fire: { target: 1 } },
        (g) => g.firePower({ target: 1 }, 5),
        'firePower',
        'fire',
      ],
      [
        'a power with no target',
        { fire: { target: null } },
        (g) => g.firePower(undefined, 5),
        'firePower',
        'fire',
      ],
    ])('%s', (_, allow, act, method, input) => {
      const h = setup(allow);

      act(h.gated);

      expect(h.runner[method]).toHaveBeenCalledTimes(1);
      expect(h.passed).toEqual([input]);
      expect(h.blocked).toEqual([]);
      expect(h.shakes).toEqual([]);
    });
  });

  it('forwards the exact arguments', () => {
    const h = setup({ cards: [A], fire: { target: 2 } });

    h.gated.tapCard(A, 123);
    h.gated.firePower({ target: 2 }, 456);

    expect(h.runner.tapCard).toHaveBeenCalledWith(A, 123);
    expect(h.runner.firePower).toHaveBeenCalledWith({ target: 2 }, 456);
  });

  it('treats a one card chain as a tap on that card', () => {
    const h = setup({ cards: [A] });

    h.gated.playChain([A], 7);

    expect(h.runner.tapCard).toHaveBeenCalledWith(A, 7);
    expect(h.runner.playChain).not.toHaveBeenCalled();
    expect(h.passed).toEqual(['card']);
  });

  describe('blocks what the step does not allow', () => {
    it('shakes a blocked card and reports it', () => {
      const h = setup({ cards: [A] });

      h.gated.tapCard(B, 5);

      expect(h.runner.tapCard).not.toHaveBeenCalled();
      expect(h.shakes).toEqual([B]);
      expect(h.blocked).toEqual(['card']);
    });

    it('shakes the first card of a chain that is not the allowed set', () => {
      const h = setup({ chain: [A, B, C] });

      h.gated.playChain([A, B], 5);

      expect(h.runner.playChain).not.toHaveBeenCalled();
      expect(h.shakes).toEqual([A]);
      expect(h.blocked).toEqual(['chain']);
    });

    it('shakes the draw pile on a blocked draw', () => {
      const h = setup({ cards: [A] });

      h.gated.tapDraw(5);

      expect(h.runner.tapDraw).not.toHaveBeenCalled();
      expect(h.shakes).toEqual(['draw']);
      expect(h.blocked).toEqual(['draw']);
    });

    it('shakes the meter on a power aimed at the wrong seat', () => {
      const h = setup({ fire: { target: 1 } });

      h.gated.firePower({ target: 2 }, 5);

      expect(h.runner.firePower).not.toHaveBeenCalled();
      expect(h.shakes).toEqual(['meter']);
      expect(h.blocked).toEqual(['fire']);
    });

    it.each<[string, (g: MatchRunner) => void, GateInput]>([
      ['a color not in the list', (g) => g.chooseColor('c', 5), 'color'],
      ['cancel', (g) => g.cancelColor(), 'cancel'],
      ['keep', (g) => g.keep(5), 'keep'],
      ['the Slam action', (g) => g.slam(), 'slam'],
      ['BLITZ!', (g) => g.tapBlitz(5), 'blitz'],
    ])('reports %s with no shake of its own', (_, act, input) => {
      const h = setup({ colors: ['a'] });

      act(h.gated);

      expect(h.blocked).toEqual([input]);
      expect(h.passed).toEqual([]);
      expect(h.shakes).toEqual([]);
    });
  });

  it('blocks every input silently while a panel shows', () => {
    const h = setup('silent');

    h.gated.tapCard(A, 5);
    h.gated.playChain([A, B], 5);
    h.gated.tapDraw(5);
    h.gated.tapBlitz(5);
    h.gated.firePower(undefined, 5);

    for (const fn of [
      h.runner.tapCard,
      h.runner.playChain,
      h.runner.tapDraw,
      h.runner.tapBlitz,
      h.runner.firePower,
    ]) {
      expect(fn).not.toHaveBeenCalled();
    }
    expect(h.blocked).toEqual([]);
    expect(h.shakes).toEqual([]);
  });

  it('reads the step at each input, so a new step opens a new input', () => {
    const h = setup({ cards: [A] });

    h.gated.tapDraw(5);
    h.setAllow({ draw: true });
    h.gated.tapDraw(6);

    expect(h.runner.tapDraw).toHaveBeenCalledTimes(1);
    expect(h.runner.tapDraw).toHaveBeenCalledWith(6);
  });

  it('never restarts the match', () => {
    const h = setup({ cards: [A] });

    h.gated.restart();

    expect(h.runner.restart).not.toHaveBeenCalled();
  });

  it('passes the session methods straight through, whatever the step', () => {
    const h = setup('silent');

    h.gated.pause('button');
    h.gated.resume();
    h.gated.markBombWarned();
    h.gated.setPeek(true);
    h.gated.dispose();

    expect(h.runner.pause).toHaveBeenCalledWith('button');
    expect(h.runner.resume).toHaveBeenCalled();
    expect(h.runner.markBombWarned).toHaveBeenCalled();
    expect(h.runner.setPeek).toHaveBeenCalledWith(true);
    expect(h.runner.dispose).toHaveBeenCalled();
  });

  it('merges the runner shakes with its own, and unsubscribes from both', () => {
    const h = setup({ cards: [A] });

    h.shakeFromRunner(C);
    h.gated.tapCard(B, 5);
    h.off();
    h.shakeFromRunner(C);
    h.gated.tapCard(B, 6);

    expect(h.shakes).toEqual([C, B]);
  });
});
