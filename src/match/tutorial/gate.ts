// The gated runner (spec 0013 AC-6): the same `MatchRunner` the table already takes, but every
// input passes only when the current step allows it. Blocked card and draw taps shake their
// target; every block shows the step's nudge. While a panel shows, inputs are blocked silently.

import type { CardId, Color, PowerArgs } from '@/engine';

import type { MatchRunner, ShakeTarget } from '../runner';
import type { Allow } from './types';

export type GateInput =
  'card' | 'chain' | 'color' | 'cancel' | 'draw' | 'keep' | 'slam' | 'blitz' | 'fire';

export interface GateControl {
  /**
   * The current step's allowed inputs, or `'silent'` when every input is blocked with no nudge
   * (a panel shows, or the next step is not on screen yet).
   */
  allow(): Allow | 'silent';
  /** Called right after an allowed input was forwarded to the runner. */
  passed(input: GateInput): void;
  /** Called when an input is blocked (not silently). */
  blocked(input: GateInput): void;
}

function sameSet(a: readonly CardId[], b: readonly CardId[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}

/** Wraps `runner` so only the inputs `control` allows reach it. */
export function gateRunner(runner: MatchRunner, control: GateControl): MatchRunner {
  const shakeListeners = new Set<(target: ShakeTarget) => void>();

  function shake(target: ShakeTarget): void {
    for (const listener of shakeListeners) listener(target);
  }

  /**
   * Runs `forward` when `ok(allow)` holds, else blocks. `shakeTarget` is shaken on a block that
   * is not silent.
   */
  function gate(
    input: GateInput,
    ok: (allow: Allow) => boolean,
    forward: () => void,
    shakeTarget?: ShakeTarget,
  ): void {
    const allow = control.allow();
    if (allow === 'silent') return;
    if (!ok(allow)) {
      if (shakeTarget !== undefined) shake(shakeTarget);
      control.blocked(input);
      return;
    }
    forward();
    control.passed(input);
  }

  function tapCard(cardId: CardId, stampMs: number): void {
    gate(
      'card',
      (a) => a.cards?.includes(cardId) === true,
      () => runner.tapCard(cardId, stampMs),
      cardId,
    );
  }

  return {
    ...runner,
    tapCard,
    playChain(cardIds: readonly CardId[], stampMs: number) {
      if (cardIds.length === 1) {
        const [only] = cardIds;
        if (only !== undefined) tapCard(only, stampMs);
        return;
      }
      gate(
        'chain',
        (a) => a.chain !== undefined && sameSet(a.chain, cardIds),
        () => runner.playChain(cardIds, stampMs),
        cardIds[0],
      );
    },
    chooseColor(color: Color, stampMs: number) {
      gate(
        'color',
        (a) => a.colors?.includes(color) === true,
        () => runner.chooseColor(color, stampMs),
      );
    },
    cancelColor() {
      gate(
        'cancel',
        (a) => a.cancel === true,
        () => runner.cancelColor(),
      );
    },
    tapDraw(stampMs: number) {
      gate(
        'draw',
        (a) => a.draw === true,
        () => runner.tapDraw(stampMs),
        'draw',
      );
    },
    keep(stampMs: number) {
      gate(
        'keep',
        (a) => a.keep === true,
        () => runner.keep(stampMs),
      );
    },
    slam() {
      gate(
        'slam',
        (a) => a.slam === true,
        () => runner.slam(),
      );
    },
    tapBlitz(stampMs: number) {
      gate(
        'blitz',
        (a) => a.blitz === true,
        () => runner.tapBlitz(stampMs),
      );
    },
    firePower(args: PowerArgs | undefined, stampMs: number) {
      const target = args && 'target' in args ? args.target : null;
      gate(
        'fire',
        (a) => a.fire !== undefined && a.fire.target === target,
        () => runner.firePower(args, stampMs),
        'meter',
      );
    },
    // Restart would draw a new deal mid lesson: the director restarts scenes itself.
    restart() {},
    onShake(listener: (target: ShakeTarget) => void) {
      shakeListeners.add(listener);
      const off = runner.onShake(listener);
      return () => {
        shakeListeners.delete(listener);
        off();
      };
    },
  };
}
