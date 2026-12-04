// Spec 0009 AC-9, AC-11: the slam roll and the race targets. A bot holds the twin and you are
// the next seat with a play held at 600 ms after the window opens: over 2000 seeded windows (the
// 3 personalities equally), the share where the bot's slam cancels your play must sit in each
// difficulty's band. The other contest (you claim at 450 ms, the current bot's turn move is
// held at its think time) is reported, not asserted: `ARENA_MEASURE=slam` prints it.

import { createMatch, deriveSeed, nextFloat, resolveRules, seedRng, view } from '../../engine';
import type { CardId, PlayerView, RngState } from '../../engine';
import { botThinkMs, slamDelay } from '../policy';
import { BOT_IDS, botProfile, DIFFICULTIES } from '../roster';
import { SKILLS, STYLES } from '../tuning';
import type { BotId, Difficulty } from '../types';

declare const process: { env: Record<string, string | undefined> };

const WINDOWS = 2000;
const HELD_PLAY_MS = 600;
const CLAIM_MS = 450;
/** Each window's stream id: away from the seat streams (0 to 3) and the lineup stream. */
const RACE_STREAM = 0x736c616d;

const BANDS: Record<Difficulty, [number, number]> = {
  easy: [0, 0.2],
  normal: [0.4, 0.6],
  hard: [0.7, 0.9],
};

/** Seat 1's view with an open window on the twin of its first number card. */
function windowView(seed: number): PlayerView {
  const { state } = createMatch({
    seed,
    rules: resolveRules('classic', { seats: 4, twists: { slamIn: true } }),
  });
  const v = view(state, 1);
  const twin = v.hand.find((id) => id < 72) as CardId;
  const target = twin % 2 === 0 ? twin + 1 : twin - 1;
  return {
    ...v,
    current: 2,
    now: 1000,
    slamWindow: { target, playedBy: 0, opensAt: 1000, closesAt: 2200, myClaim: null },
  };
}

/** Window i: its bot (personalities in turn) and its own stream. */
function race(i: number): { id: BotId; rng: RngState } {
  return { id: BOT_IDS[i % 3] as BotId, rng: seedRng(deriveSeed(i + 1, RACE_STREAM)) };
}

/** The share of windows where the bot's slam lands at or before your held play. */
function cancelShare(difficulty: Difficulty): number {
  const v = windowView(7);
  let cancels = 0;
  for (let i = 0; i < WINDOWS; i++) {
    const { id, rng } = race(i);
    const delay = slamDelay(id, difficulty, v, rng);
    // A claim beats a held move at the same `at` (AC-3).
    if (delay !== null && delay <= HELD_PLAY_MS) cancels += 1;
  }
  return cancels / WINDOWS;
}

describe('slamDelay (AC-8, AC-9)', () => {
  it('starts from the AC-9 dials', () => {
    expect(SKILLS.easy).toMatchObject({ slamNotice: 0.6, slamReactMs: [650, 1100] });
    expect(SKILLS.normal).toMatchObject({ slamNotice: 0.85, slamReactMs: [450, 700] });
    expect(SKILLS.hard).toMatchObject({ slamNotice: 0.97, slamReactMs: [350, 650] });
    expect(STYLES.aggressive.slamPace).toEqual([0.85, 0.95]);
    expect(STYLES.cautious.slamPace).toEqual([1.05, 1.2]);
    expect(STYLES.chaotic.slamPace).toEqual([0.8, 1.25]);
  });

  it('draws nothing without a twin, one draw on a miss, three on a notice', () => {
    const v = windowView(7);
    const noTwin: PlayerView = { ...v, slamWindow: null };
    const rng = seedRng(3);
    const before: RngState = [...rng];
    expect(slamDelay('volt', 'hard', noTwin, rng)).toBeNull();
    expect(rng).toEqual(before);

    for (let seed = 1; seed < 200; seed++) {
      const r = seedRng(seed);
      const probe: RngState = [...r];
      const notice = nextFloat(probe);
      const delay = slamDelay('nova', 'normal', v, r);
      if (notice >= SKILLS.normal.slamNotice) {
        expect(delay).toBeNull();
        expect(r).toEqual(probe);
      } else {
        nextFloat(probe);
        nextFloat(probe);
        expect(r).toEqual(probe);
        expect(delay).not.toBeNull();
      }
    }
  });

  it('stays within base × pace, below the window length', () => {
    const v = windowView(7);
    for (const difficulty of DIFFICULTIES) {
      const [min, max] = SKILLS[difficulty].slamReactMs;
      for (let i = 0; i < 600; i++) {
        const { id, rng } = race(i);
        const delay = slamDelay(id, difficulty, v, rng);
        if (delay === null) continue;
        const [lo, hi] = STYLES[botProfile(id).personality].slamPace;
        expect(delay).toBeGreaterThanOrEqual(Math.round(min * lo) - 1);
        expect(delay).toBeLessThanOrEqual(Math.min(v.rules.slamWindowMs - 1, Math.round(max * hi)));
      }
    }
  });
});

describe('race targets (AC-11)', () => {
  it.each(DIFFICULTIES)('%s: the bot slam cancels your 600 ms held play within the band', (d) => {
    const share = cancelShare(d);
    const [lo, hi] = BANDS[d];
    expect(share).toBeGreaterThanOrEqual(lo);
    expect(share).toBeLessThanOrEqual(hi);
  });
});

(process.env.ARENA_MEASURE === 'slam' ? describe : describe.skip)('race report', () => {
  it('prints the cancel shares and how often a 450 ms claim beats each think time', () => {
    const lines: string[] = [];
    for (const d of DIFFICULTIES) {
      lines.push(`cancel share at ${d}: ${(cancelShare(d) * 100).toFixed(1)}%`);
    }
    // The current bot's view: seat 2 holds the turn while the window is open.
    const { state } = createMatch({
      seed: 7,
      rules: resolveRules('classic', { seats: 4, twists: { slamIn: true } }),
    });
    const v2 = { ...view(state, 2), current: 2 };
    for (const id of BOT_IDS) {
      for (const d of DIFFICULTIES) {
        let beats = 0;
        for (let i = 0; i < WINDOWS; i++) {
          const rng = seedRng(deriveSeed(i + 1, RACE_STREAM));
          if (botThinkMs(id, d, v2, rng) >= CLAIM_MS) beats += 1;
        }
        lines.push(`450 ms claim beats ${id} at ${d}: ${((beats / WINDOWS) * 100).toFixed(1)}%`);
      }
    }
    console.log(lines.join('\n'));
  });
});
