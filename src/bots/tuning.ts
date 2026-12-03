// Every bot number lives here (spec 0005, Tuning). The arena suites (AC-11, AC-12) are the
// judge: change these numbers to pass them, never the tests to fit the numbers.

import type { Difficulty, Personality, SkillDials, StyleWeights } from './types';

export const STYLES: Readonly<Record<Personality, StyleWeights>> = {
  aggressive: {
    attack: 3,
    number: 0,
    wild: 0,
    wildUntil: null,
    colorChange: 0,
    shed: 0.3,
    draw: -5,
    answer: 6,
    noise: 0,
    keepDrawn: 0,
    keepDrawnKinds: 'none',
    wildColor: 'mostHeld',
    thinkMs: [450, 900],
  },
  cautious: {
    attack: -2,
    number: 1.5,
    wild: -3,
    wildUntil: 2,
    colorChange: -1,
    shed: 0.3,
    draw: -3,
    answer: 5,
    noise: 0,
    keepDrawn: 0.6,
    keepDrawnKinds: 'actions',
    wildColor: 'mostHeld',
    thinkMs: [800, 1500],
  },
  chaotic: {
    attack: 0,
    number: 0,
    wild: 2,
    wildUntil: null,
    // Spec 0005 build task 4: raised from +2 (noise cut from 3) to clear the 1.3x swap lead.
    colorChange: 3,
    shed: 0.3,
    draw: -1.5,
    answer: 3,
    noise: 2,
    keepDrawn: 0.25,
    keepDrawnKinds: 'any',
    wildColor: 'random',
    thinkMs: [300, 1700],
  },
};

export const SKILLS: Readonly<Record<Difficulty, SkillDials>> = {
  easy: { slip: 0.35, blitzMiss: 0.35, lateCall: 0.3, awareness: 'none' },
  normal: { slip: 0.12, blitzMiss: 0.12, lateCall: 0.6, awareness: 'next' },
  hard: { slip: 0.02, blitzMiss: 0.03, lateCall: 0.95, awareness: 'all' },
};

/** Awareness terms (spec 0005, Awareness terms). */
export const AWARENESS = {
  /** Skip, +2 and Wild +4 when the hit seat holds 2 cards, and 1 card. */
  attackBonus2: 3,
  attackBonus1: 5,
  /** Nova only, +2 and Wild +4, replacing the attack bonus. */
  holdLift2: 4,
  holdLift1: 6,
  /** `all` only: a Flip handing the turn to a low seat, and turning away from one. */
  redirectToLow: -4,
  redirectAwayFromLow: 2,
  /** `all` only: a Wild or Wild +4 from 3 or fewer cards while another candidate exists. */
  endgameHand: 3,
  endgameWild: -3,
  /** `all` only: card points divided by this when any rival holds 2 or fewer. */
  shedPointsDivisor: 10,
  /** A seat at or below this many cards counts as low. */
  lowHand: 2,
} as const;

/** Think time adjustments (AC-10). */
export const THINK = {
  perExtraCandidateMs: 80,
  maxExtraCandidates: 5,
  singleCandidateFactor: 0.6,
} as const;

/** Late BLITZ! call delay after the settle that opened the window: 500 to 1799 ms (AC-9). */
export const LATE_CALL_MIN_MS = 500;
export const LATE_CALL_SPAN_MS = 1300;
