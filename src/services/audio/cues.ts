// The cue registry (spec 0012, Cue table and AC-18): the 40 SFX files, one per cue id. `kind`
// sets the length cap the asset was cut to, and `haptic` is the haptic the cue carries when it
// is your own move (the dev panel's "Play every cue" fires it; the match cue map has the full
// rules per event). Credits for every file live in `assets/sounds/CREDITS.md`.

import type { HapticLevel } from '@/services/haptics';

export type CueKind = 'hit' | 'stinger' | 'loop';

interface CueEntry {
  asset: number;
  kind: CueKind;
  haptic?: HapticLevel;
}

const REGISTRY = {
  deal: { asset: require('../../../assets/sounds/sfx/deal.wav'), kind: 'hit' },
  'card.play': {
    asset: require('../../../assets/sounds/sfx/card.play.wav'),
    kind: 'hit',
    haptic: 'light',
  },
  'chain.2': {
    asset: require('../../../assets/sounds/sfx/chain.2.wav'),
    kind: 'stinger',
    haptic: 'medium',
  },
  'chain.3': {
    asset: require('../../../assets/sounds/sfx/chain.3.wav'),
    kind: 'stinger',
    haptic: 'heavy',
  },
  'chain.4': {
    asset: require('../../../assets/sounds/sfx/chain.4.wav'),
    kind: 'stinger',
    haptic: 'success',
  },
  'card.draw': {
    asset: require('../../../assets/sounds/sfx/card.draw.wav'),
    kind: 'hit',
    haptic: 'light',
  },
  'wild.color': { asset: require('../../../assets/sounds/sfx/wild.color.wav'), kind: 'hit' },
  reverse: { asset: require('../../../assets/sounds/sfx/reverse.wav'), kind: 'hit' },
  skip: { asset: require('../../../assets/sounds/sfx/skip.wav'), kind: 'hit', haptic: 'light' },
  'turn.you': { asset: require('../../../assets/sounds/sfx/turn.you.wav'), kind: 'hit' },
  reshuffle: { asset: require('../../../assets/sounds/sfx/reshuffle.wav'), kind: 'hit' },
  'penalty.stack': {
    asset: require('../../../assets/sounds/sfx/penalty.stack.wav'),
    kind: 'hit',
    haptic: 'light',
  },
  'penalty.bounce': {
    asset: require('../../../assets/sounds/sfx/penalty.bounce.wav'),
    kind: 'hit',
    haptic: 'medium',
  },
  'penalty.hit': {
    asset: require('../../../assets/sounds/sfx/penalty.hit.wav'),
    kind: 'hit',
    haptic: 'warning',
  },
  'shield.down': { asset: require('../../../assets/sounds/sfx/shield.down.wav'), kind: 'hit' },
  'blitz.call': {
    asset: require('../../../assets/sounds/sfx/blitz.call.wav'),
    kind: 'stinger',
    haptic: 'success',
  },
  'blitz.miss': {
    asset: require('../../../assets/sounds/sfx/blitz.miss.wav'),
    kind: 'hit',
    haptic: 'error',
  },
  'power.armed': {
    asset: require('../../../assets/sounds/sfx/power.armed.wav'),
    kind: 'hit',
    haptic: 'medium',
  },
  'power.freeze': {
    asset: require('../../../assets/sounds/sfx/power.freeze.wav'),
    kind: 'stinger',
    haptic: 'heavy',
  },
  'power.wildfire': {
    asset: require('../../../assets/sounds/sfx/power.wildfire.wav'),
    kind: 'stinger',
    haptic: 'heavy',
  },
  'power.steal': {
    asset: require('../../../assets/sounds/sfx/power.steal.wav'),
    kind: 'stinger',
    haptic: 'heavy',
  },
  'power.shield': {
    asset: require('../../../assets/sounds/sfx/power.shield.wav'),
    kind: 'stinger',
    haptic: 'heavy',
  },
  'slam.ready': {
    asset: require('../../../assets/sounds/sfx/slam.ready.wav'),
    kind: 'hit',
    haptic: 'light',
  },
  'slam.win': {
    asset: require('../../../assets/sounds/sfx/slam.win.wav'),
    kind: 'stinger',
    haptic: 'heavy',
  },
  'slam.thud': {
    asset: require('../../../assets/sounds/sfx/slam.thud.wav'),
    kind: 'hit',
    haptic: 'medium',
  },
  'clock.buzzer': {
    asset: require('../../../assets/sounds/sfx/clock.buzzer.wav'),
    kind: 'hit',
    haptic: 'warning',
  },
  'clock.kept': {
    asset: require('../../../assets/sounds/sfx/clock.kept.wav'),
    kind: 'hit',
    haptic: 'light',
  },
  'clock.tick': {
    asset: require('../../../assets/sounds/sfx/clock.tick.wav'),
    kind: 'hit',
    haptic: 'tick',
  },
  'bomb.lit': {
    asset: require('../../../assets/sounds/sfx/bomb.lit.wav'),
    kind: 'hit',
    haptic: 'medium',
  },
  'bomb.fuse': { asset: require('../../../assets/sounds/sfx/bomb.fuse.wav'), kind: 'loop' },
  'bomb.pass': {
    asset: require('../../../assets/sounds/sfx/bomb.pass.wav'),
    kind: 'hit',
    haptic: 'light',
  },
  'bomb.tick': {
    asset: require('../../../assets/sounds/sfx/bomb.tick.wav'),
    kind: 'hit',
    haptic: 'tick',
  },
  'bomb.blast': {
    asset: require('../../../assets/sounds/sfx/bomb.blast.wav'),
    kind: 'stinger',
    haptic: 'heavy',
  },
  'match.win': {
    asset: require('../../../assets/sounds/sfx/match.win.wav'),
    kind: 'stinger',
    haptic: 'success',
  },
  'match.lose': {
    asset: require('../../../assets/sounds/sfx/match.lose.wav'),
    kind: 'stinger',
    haptic: 'warning',
  },
  'ui.tap': {
    asset: require('../../../assets/sounds/sfx/ui.tap.wav'),
    kind: 'hit',
    haptic: 'tick',
  },
  'ui.go': {
    asset: require('../../../assets/sounds/sfx/ui.go.wav'),
    kind: 'hit',
    haptic: 'medium',
  },
  // Spec 0013 AC-17: a tutorial step's goal was met.
  'tutorial.step': {
    asset: require('../../../assets/sounds/sfx/tutorial.step.wav'),
    kind: 'hit',
    haptic: 'light',
  },
  // Spec 0015 AC-9: each "Level N!" in the XP reveal, and each unlock card shown.
  'progress.levelUp': {
    asset: require('../../../assets/sounds/sfx/progress.levelUp.wav'),
    kind: 'stinger',
    haptic: 'success',
  },
  'progress.unlock': {
    asset: require('../../../assets/sounds/sfx/progress.unlock.wav'),
    kind: 'hit',
  },
} as const satisfies Record<string, CueEntry>;

export type CueId = keyof typeof REGISTRY;

/** Every cue id, in Cue table order. */
export const CUE_IDS = Object.keys(REGISTRY) as CueId[];

export function cueEntry(id: CueId): CueEntry {
  return REGISTRY[id];
}

/** The cue ids that play in a pool on the Expo Go backend (AC-16): rapid, overlapping hits. */
export const POOLED_CUES: readonly CueId[] = ['card.play', 'card.draw'];

/** The two music loops (AC-9, AC-18): AAC, stereo, seamless. Made by `scripts/synth-music.py`. */
const MUSIC = {
  'music.menu': require('../../../assets/sounds/music/menu.m4a'),
  'music.match': require('../../../assets/sounds/music/match.m4a'),
} as const satisfies Record<string, number>;

export type MusicId = keyof typeof MUSIC;

export function musicAsset(id: MusicId): number {
  return MUSIC[id];
}
