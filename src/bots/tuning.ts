// Every bot number lives here (spec 0005, Tuning). The arena suites (AC-11, AC-12) are the
// judge: change these numbers to pass them, never the tests to fit the numbers. Spec 0007 adds
// the chain weights and `chainCap` (AC-18, AC-19); only those may be tuned for the Blitz arena
// (AC-21), and the Classic weights stay fixed (AC-20). Spec 0007 build task 3: the starting
// weights measured Volt 1.47x and Nova 1.22x at Normal; Volt `actionSet` went 1.5 to 3 and
// `numberChain` 0 to -2, Nova `numberChain` 1.5 to 2.5, Pixel `actionSet` 0 to -1 and
// `numberChain` 0 to -3, measuring Volt 2.24x and Nova 1.35x (`ARENA_MEASURE=blitz`).
// Spec 0008 adds the fire terms and `powerAim` (AC-19, AC-20); only those may be tuned for
// the balance arena (AC-22). Spec 0009 adds `slamNotice`, `slamReactMs` and `slamPace` (AC-9);
// only those may be tuned for the slam arenas and race targets (AC-10, AC-11). Spec 0011 adds
// `BOMB` (AC-4); only it may be tuned for the bomb arena (AC-5).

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
    chainCard: 2,
    numberChain: -2,
    actionSet: 3,
    goOut: 10,
    // Spec 0008 AC-20: the fire step.
    fireAt: 1,
    freezeThreat: 1,
    freezeNext: 2,
    stealPerCell: 1,
    stealArmed: 2,
    burnPerCard: 2,
    burnPoints: 0.1,
    shieldStack: 1,
    shieldThreat: 0.5,
    // Spec 0009 AC-9: the slam pace.
    slamPace: [0.85, 0.95],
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
    chainCard: 1,
    numberChain: 2.5,
    actionSet: 0,
    goOut: 10,
    // Spec 0008 AC-20: the fire step.
    fireAt: 4,
    freezeThreat: 0.75,
    freezeNext: 1,
    stealPerCell: 1.5,
    stealArmed: 3,
    burnPerCard: 2.5,
    burnPoints: 0.2,
    shieldStack: 2,
    shieldThreat: 1.5,
    // Spec 0009 AC-9: the slam pace.
    slamPace: [1.05, 1.2],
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
    chainCard: 0.5,
    numberChain: -3,
    actionSet: -1,
    goOut: 10,
    // Spec 0008 AC-20: the fire step.
    fireAt: 2,
    freezeThreat: 0.5,
    freezeNext: 0,
    stealPerCell: 1,
    stealArmed: 1,
    burnPerCard: 2,
    burnPoints: 0,
    shieldStack: 1,
    shieldThreat: 0.5,
    // Spec 0009 AC-9: the slam pace.
    slamPace: [0.8, 1.25],
  },
};

export const SKILLS: Readonly<Record<Difficulty, SkillDials>> = {
  easy: {
    slip: 0.35,
    blitzMiss: 0.35,
    lateCall: 0.3,
    awareness: 'none',
    chainCap: 2,
    powerAim: 'random',
    slamNotice: 0.6,
    slamReactMs: [650, 1100],
  },
  normal: {
    slip: 0.12,
    blitzMiss: 0.12,
    lateCall: 0.6,
    awareness: 'next',
    chainCap: 3,
    powerAim: 'best',
    slamNotice: 0.85,
    slamReactMs: [450, 700],
  },
  hard: {
    slip: 0.02,
    blitzMiss: 0.03,
    lateCall: 0.95,
    awareness: 'all',
    chainCap: null,
    powerAim: 'best',
    slamNotice: 0.97,
    slamReactMs: [350, 650],
  },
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

/**
 * Spec 0011 AC-4: the bomb terms, one block for every personality, gated by awareness. With
 * the bomb held at `next` and `all`: every play and chain adds `passBonus`, plus
 * `lowFuseBonus` when the fuse has `lowFuseMs` or less left at the move's planned time. At
 * `all` only: lighting a Bomb on a low seat adds `lightToLow`, passing to one `passToLow`.
 * Holding at `lowFuseMs` or less, `next` and `all` cap a turn move's think at `hurryThinkMs`.
 */
export const BOMB = {
  passBonus: 3,
  lowFuseBonus: 3,
  lowFuseMs: 5000,
  lightToLow: 4,
  passToLow: 2,
  hurryThinkMs: 300,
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
