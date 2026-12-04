// The measuring sweep (spec 0005, build task 4): prints each win share and fingerprint ratio
// so `tuning.ts` can be tuned from real numbers. Opt in: `ARENA_MEASURE=1 npx jest arenaMeasure`.
// `ARENA_SEEDS` overrides the seed counts (default 2000 win rate, 1000 fingerprint seeds).

import {
  characterBalance,
  chainFingerprints,
  chainLead,
  fingerprints,
  lead,
  meanChainCards,
  standInWinShare,
} from './support/arenaRuns';

declare const process: { env: Record<string, string | undefined> };

const enabled = process.env.ARENA_MEASURE === '1';
/** `ARENA_MEASURE=blitz` runs only the Blitz chain sweep (spec 0007 AC-21). */
const blitz = process.env.ARENA_MEASURE === 'blitz';
/** `ARENA_MEASURE=powers` runs only the character balance sweep (spec 0008 AC-22). */
const powers = process.env.ARENA_MEASURE === 'powers';
const seeds = Number(process.env.ARENA_SEEDS ?? 0);

(enabled ? describe : describe.skip)('arena measuring sweep', () => {
  it('prints win shares and fingerprints', () => {
    const lines: string[] = [];
    for (const d of ['easy', 'normal', 'hard'] as const) {
      const share = standInWinShare(d, seeds || 2000);
      lines.push(`win share vs ${d}: ${(share * 100).toFixed(1)}%`);
    }
    const f = fingerprints(seeds ? Math.ceil(seeds / 2) : 1000);
    for (const [id, fp] of Object.entries(f)) {
      lines.push(
        `${id}: attack ${fp.attackPromptness.toFixed(3)} lateWild ${fp.lateWildShare.toFixed(3)} ` +
          `swap ${fp.colorSwapRate.toFixed(3)} ${JSON.stringify(fp.totals)}`,
      );
    }
    lines.push(
      `leads: volt attack ${lead(f, 'volt', 'attackPromptness').toFixed(2)}x, ` +
        `nova lateWild ${lead(f, 'nova', 'lateWildShare').toFixed(2)}x, ` +
        `pixel swap ${lead(f, 'pixel', 'colorSwapRate').toFixed(2)}x`,
    );
    console.log(lines.join('\n'));
  });
});

(blitz ? describe : describe.skip)('Blitz chain measuring sweep (spec 0007 AC-21)', () => {
  it('prints chain fingerprints per difficulty', () => {
    const n = seeds || 1000;
    const lines: string[] = [];
    for (const d of ['easy', 'normal', 'hard'] as const) {
      const f = chainFingerprints(n, d);
      lines.push(`${d}: mean cards per chain ${meanChainCards(f).toFixed(3)}`);
      for (const [id, fp] of Object.entries(f)) {
        lines.push(
          `  ${id}: actionSetRate ${fp.actionSetRate.toFixed(3)} ` +
            `numberChainShare ${fp.numberChainShare.toFixed(3)} ${JSON.stringify(fp.totals)}`,
        );
      }
      lines.push(
        `  leads: volt actionSet ${chainLead(f, 'volt', 'actionSetRate').toFixed(2)}x, ` +
          `nova numberChain ${chainLead(f, 'nova', 'numberChainShare').toFixed(2)}x`,
      );
    }
    console.log(lines.join('\n'));
  });
});

(powers ? describe : describe.skip)('character balance sweep (spec 0008 AC-22)', () => {
  it('prints each character win rate and the fires per personality', () => {
    const b = characterBalance(seeds || 1000, 'normal');
    const lines = Object.entries(b.wins).map(
      ([id, w]) => `${id}: ${((w / b.seeds) * 100).toFixed(1)}%`,
    );
    lines.push(`capped ${b.capped}, fires per match ${(b.fires / b.seeds).toFixed(2)}`);
    for (const [id, by] of Object.entries(b.firesBy)) lines.push(`${id}: ${JSON.stringify(by)}`);
    console.log(lines.join('\n'));
  });
});
