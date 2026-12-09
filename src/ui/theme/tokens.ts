/**
 * Blitz Deck design tokens (spec 0003, token model). The single source of truth for every
 * color, font, size, glow and motion value. RN styles and Skia paints both read this file.
 *
 * Rules:
 *  - Every color is an explicit lowercase `#rrggbb` or `#rrggbbaa` (no derived colors at runtime),
 *    so `docs/DESIGN.md` can mirror it exactly. Change both in the same commit (drift test).
 *  - All sizes are design units: the 390 × 844 design space (spec 0001), scaled by `useScale()`.
 *  - Pure data only: no React, no React Native, so tests and config can import it anywhere.
 */
import type { ActionFace, CharacterId, Color, FireBlock, PowerId, WildFace } from '@/engine';

export type CardColor = Color;
export type CardSize = 'sm' | 'md' | 'lg';
export type CardStateName = 'rest' | 'playable' | 'selected' | 'disabled';
export type DurationName = 'instant' | 'quick' | 'base' | 'slow' | 'hero';
export type SpringName = 'snappy' | 'bouncy' | 'gentle';
export type EffectsTier = 'high' | 'low';
export type TypeVariant = 'hero' | 'title' | 'heading' | 'body' | 'label' | 'caption';
export type FamilyName = 'display' | 'ui';
export type FaceKey = 'number' | ActionFace | WildFace;

const card = {
  a: { base: '#ff2bd6', dim: '#ff2bd659' },
  b: { base: '#22e4ff', dim: '#22e4ff59' },
  c: { base: '#b6ff2e', dim: '#b6ff2e59' },
  d: { base: '#ffb020', dim: '#ffb02059' },
} as const satisfies Record<CardColor, { base: string; dim: string }>;

export const color = {
  card,
  prism: {
    stops: [card.a.base, card.b.base, card.c.base, card.d.base],
    edge: '#ffffff',
  },
  bomb: { core: '#fff4e0', glow: '#ff4d5e' },
  ui: {
    ink: '#edebff',
    inkDim: '#9c97c9',
    surface: '#120d2e',
    surfaceEdge: '#6c5cff',
    cardBody: '#0e0a22',
    focus: '#ffffff',
    success: '#5cffb0',
    warn: '#ffe14d',
    danger: '#ff4d5e',
  },
} as const;

/** Color shapes, one per card color, so color is never the only cue. 12 × 12 viewBox. */
export const symbol = {
  a: { name: 'diamond', path: 'M6 0.6 L11.4 6 L6 11.4 L0.6 6 Z' },
  b: { name: 'circle', path: 'M6 0.8 A5.2 5.2 0 1 1 5.99 0.8 Z' },
  c: { name: 'triangle', path: 'M6 0.8 L11.6 11 L0.4 11 Z' },
  d: { name: 'square', path: 'M1.4 1.4 H10.6 V10.6 H1.4 Z' },
} as const satisfies Record<CardColor, { name: string; path: string }>;

export const type = {
  family: {
    display: { name: 'Chakra Petch', assets: ['ChakraPetch_600SemiBold', 'ChakraPetch_700Bold'] },
    ui: { name: 'Inter', assets: ['Inter_400Regular', 'Inter_600SemiBold'] },
  },
  scale: {
    hero: { family: 'display', size: 48, weight: 700 },
    title: { family: 'display', size: 32, weight: 700 },
    heading: { family: 'display', size: 22, weight: 600 },
    body: { family: 'ui', size: 16, weight: 400 },
    label: { family: 'ui', size: 14, weight: 600 },
    caption: { family: 'ui', size: 12, weight: 400 },
  },
  /** Card numerals, display 700. `corner` is the corner mark on `md` and `lg`. */
  cardNumeral: { sm: 26, md: 46, lg: 74, corner: 13 },
  maxScale: 1.3,
} as const satisfies {
  family: Record<FamilyName, { name: string; assets: readonly [string, string] }>;
  scale: Record<TypeVariant, { family: FamilyName; size: number; weight: 400 | 600 | 700 }>;
  cardNumeral: Record<CardSize | 'corner', number>;
  maxScale: number;
};

export const space = [2, 4, 8, 12, 16, 24, 32, 48] as const;

export const radius = {
  card: { sm: 6, md: 10, lg: 14 },
  button: 14,
  panel: 18,
  chip: 999,
} as const;

export const size = {
  card: {
    ratio: 5 / 7,
    sm: { width: 44, height: 62 },
    md: { width: 76, height: 106 },
    lg: { width: 120, height: 168 },
  },
  hit: { min: 44 },
} as const;

/** Your hand on the match table (spec 0004). Starting values, tuned on device. */
export const hand = {
  /** Most cards in one fanned row; above this the hand splits into rows. */
  rowMax: 12,
  /** Every card keeps a tappable strip at least this wide. */
  minStrip: 20,
  rowGap: 40,
  /** Hand opacity while it is not your turn. */
  idleOpacity: 0.85,
  /** A sideways move this far, before the upward flick starts, begins a chain (spec 0007). */
  slideStart: 12,
  /** A slide lifted this far below the lowest hand row's center cancels the chain (spec 0007). */
  cancelDrop: 36,
} as const;

/**
 * Combo chain feel (spec 0007, AC-13 to AC-15). Tier arrays run 2 cards, 3 cards, 4 or more.
 * Starting values, tuned on device.
 */
export const chain = {
  /** A chain's cards leave the hand this far apart, in ms. Mirrors `CHAIN_STAGGER_MS` (budget.ts). */
  stagger: 90,
  /** Callout scale per tier. */
  calloutScale: [1, 1.25, 1.5],
  /** An opponent's callout and particles, as a share of yours. */
  opponentScale: 0.6,
  /** Particles per tier, as a share of the win burst's count for the effects tier. */
  particleShare: [0, 0.35, 1],
  /** The 4+ table edge flash: a ramp of the vignette to Hot Magenta and back, in ms. */
  edgeFlashMs: 200,
  /** How strong the Magenta edge gets at the flash's peak. */
  edgeFlashPeak: 0.7,
  /** The starter hint (AC-15): a dashed "linked" edge this far outside the card, this thick. */
  hintGap: 4,
  hintStroke: 1.5,
  /** One pip on a rival's chip (AC-13): diameter and gap. */
  pip: 6,
  pipGap: 3,
} as const satisfies {
  stagger: number;
  calloutScale: readonly [number, number, number];
  opponentScale: number;
  particleShare: readonly [number, number, number];
  edgeFlashMs: number;
  edgeFlashPeak: number;
  hintGap: number;
  hintStroke: number;
  pip: number;
  pipGap: number;
};

/** Opponents on the match table (spec 0004). */
export const opponent = {
  /** Most card backs shown in an opponent's fan. */
  maxBacks: 7,
} as const;

export const cardState = {
  rest: { outline: 1.5, glow: 0.55, bodyOpacity: 1, lift: 0, scale: 1 },
  // Raised 6 so it differs from `rest` by position, even in a still frame or under Reduce
  // Motion, when the pulse stops (critique F5).
  playable: { outline: 3, glow: 0.9, bodyOpacity: 1, lift: 6, scale: 1 },
  selected: { outline: 2.5, glow: 1.0, bodyOpacity: 1, lift: 14, scale: 1.06 },
  disabled: { outline: 1, glow: 0.2, bodyOpacity: 0.45, lift: 0, scale: 1 },
} as const satisfies Record<
  CardStateName,
  { outline: number; glow: number; bodyOpacity: number; lift: number; scale: number }
>;

/** The `playable` pulse: glow 0.9 to 1.0 over `slow`, looping. */
export const playablePulse = { from: 0.9, to: 1.0, duration: 'slow' } as const satisfies {
  from: number;
  to: number;
  duration: DurationName;
};

export const glow = {
  sigma: { sm: 4, md: 8, lg: 12 },
  /** pad = 2 × sigma: the sprite extends this far past the card on every side. */
  pad: { sm: 8, md: 16, lg: 24 },
  bakeScaleMax: 3,
  textShadowRadius: { sm: 4, md: 8, lg: 12 },
} as const satisfies {
  sigma: Record<CardSize, number>;
  pad: Record<CardSize, number>;
  bakeScaleMax: number;
  textShadowRadius: Record<CardSize, number>;
};

export const press = {
  scale: 0.96,
  flareGlow: { from: 0.55, to: 1.0 },
  flareOutline: { from: 1.5, to: 2.5 },
  in: 'instant',
  out: 'base',
} as const satisfies {
  scale: number;
  flareGlow: { from: number; to: number };
  flareOutline: { from: number; to: number };
  in: DurationName;
  out: DurationName;
};

const durations = { instant: 90, quick: 160, base: 240, slow: 400, hero: 700 } as const;

export const motion = {
  duration: durations,
  spring: {
    snappy: { damping: 20, stiffness: 320 },
    bouncy: { damping: 12, stiffness: 220 },
    gentle: { damping: 26, stiffness: 140 },
  },
  /** Reduce Motion: every duration capped at 160, every spring replaced by `quick` timing. */
  reduced: {
    duration: { instant: 90, quick: 160, base: 160, slow: 160, hero: 160 },
    spring: { snappy: 'quick', bouncy: 'quick', gentle: 'quick' },
  },
} as const satisfies {
  duration: Record<DurationName, number>;
  spring: Record<SpringName, { damping: number; stiffness: number }>;
  reduced: {
    duration: Record<DurationName, number>;
    spring: Record<SpringName, DurationName>;
  };
};

/**
 * The tutorial spotlight (spec 0013 AC-8): the dim over the table (its background at 70%), and
 * the rounded cutout around the spotlit control, padded by `space[2]`. The cutout's outline is
 * `color.ui.focus`, pulsing like `playablePulse`.
 */
export const tutorial = {
  scrim: '#0b0820b3',
  cutoutRadius: 14,
  cutoutPad: space[2],
} as const;

/**
 * The neon `Toggle` (spec 0014 AC-3): a tube with a sliding thumb, sizes in design units. On,
 * the tube and thumb light in `onColor` with glow; off, the tube is `ui.inkDim` at `offOpacity`
 * with no glow and the thumb sits left, so the state never reads by color alone. Starting
 * values, tuned in the gallery.
 */
export const toggle = {
  trackWidth: 52,
  trackHeight: 30,
  thumbSize: 22,
  onColor: color.ui.surfaceEdge,
  offOpacity: 0.6,
} as const;

export const effects = {
  high: { particleBudget: 300, gridShimmer: true, screenShake: true },
  low: { particleBudget: 120, gridShimmer: false, screenShake: false },
} as const satisfies Record<
  EffectsTier,
  { particleBudget: number; gridShimmer: boolean; screenShake: boolean }
>;

export const jank = {
  frameMs: 1000 / 60,
  /** The spike's rule: a frame noticeably over the 60fps budget (1000/60 + 4). */
  jankMs: 1000 / 60 + 4,
  /** Gaps longer than this are backgrounding, not jank, and are ignored. */
  ignoreGapMs: 500,
  window: 120,
  badRatio: 0.1,
  badWindows: 3,
} as const;

/** A baked art image (`require` of a PNG with `@2x` and `@3x` beside it). */
export type LookImage = number;

export interface TableLook {
  bg: string;
  bgCenter: string;
  grid: string;
  vignette: string;
  /** The baked table art, drawn cover fit under the vignette. Absent for `neonGrid`. */
  image?: LookImage;
}

export interface CardBackLook {
  body: string;
  frame: string;
  logo: string;
  /** The baked back art, drawn over the whole card. Absent for `blitz`. */
  image?: LookImage;
}

/** The active look: one card back and one table, composed by `composeTheme` (spec 0015). */
export interface Theme {
  table: TableLook;
  cardBack: CardBackLook;
}

/**
 * The card backs and tables you can equip (spec 0015 AC-14, AC-15). `blitz` and `neonGrid` are the
 * defaults, drawn in code. The six others draw baked art (`assets/art/src/*.svg`, `pnpm bake:art`);
 * their colors match the art and fill in while the image loads. A table's `bg` is its darkest
 * ground and `bgCenter` the middle where the piles sit, so the contrast test covers both.
 */
export const looks = {
  cardBack: {
    blitz: { body: '#0e0a22', frame: '#8b7bff', logo: '#8b7bff' },
    circuit: {
      body: '#062530',
      frame: '#22e4ff',
      logo: '#22e4ff',
      image: require('../../../assets/art/backs/circuit.png') as LookImage,
    },
    afterglow: {
      body: '#1c0628',
      frame: '#ff2bd6',
      logo: '#ff2bd6',
      image: require('../../../assets/art/backs/afterglow.png') as LookImage,
    },
    arcadeToken: {
      body: '#0b1306',
      frame: '#b6ff2e',
      logo: '#b6ff2e',
      image: require('../../../assets/art/backs/arcadeToken.png') as LookImage,
    },
  },
  table: {
    neonGrid: { bg: '#0b0820', bgCenter: '#140f38', grid: '#7c6cff21', vignette: '#0000008c' },
    rooftop: {
      bg: '#0b0820',
      bgCenter: '#0d0824',
      grid: '#ff2bd61f',
      vignette: '#0000008c',
      image: require('../../../assets/art/tables/rooftop.png') as LookImage,
    },
    deepTide: {
      bg: '#020f14',
      bgCenter: '#07363f',
      grid: '#22e4ff1f',
      vignette: '#0000009e',
      image: require('../../../assets/art/tables/deepTide.png') as LookImage,
    },
    copperLounge: {
      bg: '#120603',
      bgCenter: '#36180a',
      grid: '#ffb0201a',
      vignette: '#0000008c',
      image: require('../../../assets/art/tables/copperLounge.png') as LookImage,
    },
  },
} as const satisfies {
  cardBack: Record<string, CardBackLook>;
  table: Record<string, TableLook>;
};

export type CardBackLookId = keyof typeof looks.cardBack;
export type TableLookId = keyof typeof looks.table;

/**
 * The Design Gallery's throwaway second look that proves the theme seam (spec 0003 AC-12). It
 * never ships to players.
 */
export const galleryAlt = {
  table: { bg: '#04161a', bgCenter: '#0a2e33', grid: '#22e4ff1f', vignette: '#0000009e' },
  cardBack: { body: '#061417', frame: '#5cffb0', logo: '#5cffb0' },
} as const satisfies Theme;

/**
 * Player facing names. Every user visible color and action name comes from here (AC-15).
 * Never show the engine's internal face names.
 */
export const names = {
  color: { a: 'Magenta', b: 'Cyan', c: 'Lime', d: 'Amber' },
  face: {
    skip: { label: 'Block', spoken: 'Block' },
    reverse: { label: 'Flip', spoken: 'Flip' },
    draw2: { label: '+2', spoken: 'plus 2' },
    wild: { label: 'Prism', spoken: 'Prism' },
    wild4: { label: 'Prism +4', spoken: 'Prism plus 4' },
    bomb: { label: 'Bomb', spoken: 'Bomb' },
  },
  faceDown: 'Face down card',
  /** Table banners (spec 0004, AC-4, AC-13). */
  banner: { yourTurn: 'Your turn', youWin: 'YOU WIN' },
  /**
   * Action callouts over the table (spec 0004, AC-8). A stack shows `stackPrefix` + its total
   * ("+4"); a Prism's color call shows the color name + `colorSuffix` ("Magenta!").
   */
  callout: {
    block: 'Block!',
    flip: 'Flip!',
    stackPrefix: '+',
    colorSuffix: '!',
    blitz: 'BLITZ!',
    missedBlitz: 'Missed BLITZ!',
    reshuffle: 'Reshuffle!',
  },
  /** Chain callouts (spec 0007, AC-14). `{n}` is the chain's card count. */
  combo: 'COMBO x{n}',
  blitzChain: 'BLITZ CHAIN x{n}',
  /**
   * Shot Clock words (spec 0010 AC-12 to AC-14). Screen reader lines are announced politely.
   * `{n}` is the cards drawn or taken, `{name}` a rival's name.
   */
  clock: {
    timeUp: "Time's up!",
    kept: 'Kept',
    timeouts: 'Timeouts',
    youDrew: "Time's up, you drew {n}",
    youTook: "Time's up, you took {n}",
    rivalOut: '{name} ran out of time',
    warning: '3 seconds',
  },
  /**
   * Hot Potato Bomb words (spec 0011 AC-13 to AC-15). Screen reader lines are announced politely.
   * `{time}` is "N seconds" (or "1 second"), `{name}` a rival's name, `{n}` the cards drawn.
   */
  bomb: {
    lit: 'Bomb lit!',
    onYou: 'Bomb on you!',
    boom: 'BOOM! +{n}',
    blasts: 'Blasts',
    litOnYou: 'Bomb lit on you, {time}',
    passedToYou: 'Bomb on you, {time}',
    litOn: 'Bomb lit on {name}',
    passedTo: 'Bomb passed to {name}',
    warning: 'Bomb, 5 seconds',
    youBlew: 'Boom, you drew {n}',
    rivalBlew: "{name}'s bomb blew, drew {n}",
    /** Added to the holder's chip label. */
    holding: 'holding the bomb',
  },
} as const satisfies {
  color: Record<CardColor, string>;
  face: Record<ActionFace | WildFace, { label: string; spoken: string }>;
  faceDown: string;
  banner: { yourTurn: string; youWin: string };
  callout: Record<
    'block' | 'flip' | 'stackPrefix' | 'colorSuffix' | 'blitz' | 'missedBlitz' | 'reshuffle',
    string
  >;
  combo: string;
  blitzChain: string;
  clock: Record<
    'timeUp' | 'kept' | 'timeouts' | 'youDrew' | 'youTook' | 'rivalOut' | 'warning',
    string
  >;
  bomb: Record<
    | 'lit'
    | 'onYou'
    | 'boom'
    | 'blasts'
    | 'litOnYou'
    | 'passedToYou'
    | 'litOn'
    | 'passedTo'
    | 'warning'
    | 'youBlew'
    | 'rivalBlew'
    | 'holding',
    string
  >;
};

/** A character's looks (spec 0008, Data model sketch). Rules live in the engine's `CHARACTERS`. */
export interface CharacterLook {
  name: string;
  powerName: string;
  /** One line, shown in the picker and the rival info card. */
  powerText: string;
  /** A palette color, never a new hex. */
  color: string;
  icon: 'Snowflake' | 'Fire' | 'HandGrabbing' | 'ShieldChevron' | 'Shuffle';
}

/** Every character's looks, plus Random's (spec 0008 AC-9, AC-10). Names change in one line. */
export const characters = {
  random: {
    name: 'Random',
    powerName: 'Surprise',
    powerText: 'A surprise every match',
    color: color.ui.ink,
    icon: 'Shuffle',
  },
  frostbyte: {
    name: 'Frostbyte',
    powerName: 'Freeze',
    powerText: "Skip a rival's next turn",
    color: color.card.b.base,
    icon: 'Snowflake',
  },
  ember: {
    name: 'Ember',
    powerName: 'Wildfire',
    powerText: 'Burn up to 2 cards of the active color',
    color: color.card.d.base,
    icon: 'Fire',
  },
  glitch: {
    name: 'Glitch',
    powerName: 'Steal',
    powerText: "Take a rival's meter",
    color: color.card.a.base,
    icon: 'HandGrabbing',
  },
  aegis: {
    name: 'Aegis',
    powerName: 'Shield',
    powerText: 'Bounce the next stack and block powers',
    color: color.card.c.base,
    icon: 'ShieldChevron',
  },
} as const satisfies Record<CharacterId | 'random', CharacterLook>;

/** Power words for the fire control and aim mode (spec 0008 AC-12, AC-13, AC-17). */
export const powerWords = {
  /** The reason line under a dim full meter, shown for `reasonLineMs`. */
  fireBlock: {
    noTarget: 'No rival to hit',
    noCards: 'No cards of this color',
    shielded: 'Shield already up',
  },
  reasonLineMs: 1500,
  blitzOnly: 'Characters are Blitz only',
  /** `{power}` is the power's name. */
  fire: 'Fire {power}',
  target: 'Target with {power}',
  burn: 'Burn',
  unburn: 'Unburn',
  shieldUp: 'Shield up',
  back: 'Back',
  /** Announced as aim mode opens, and shown as its prompt. */
  prompt: {
    freeze: '{power}, choose a rival',
    steal: '{power}, choose a rival',
    wildfire: '{power}, choose up to 2 cards',
    shield: '{power}, confirm',
  },
  cancelled: 'Power cancelled',
  /** The cut in banner's words: the power's name in caps. */
  fired: '{power}!',
  /** Screen reader fire lines (AC-14): `{who}` is the firer, "You" for you. */
  firedAt: '{who} fired {power} at {target}',
  firedSelf: '{who} fired {power}',
  you: 'you',
  /** The result panel line (AC-18). */
  powersFired: 'Powers fired',
  /** Rival info card (AC-16). */
  infoLabel: '{name}, {character}, {power}: {text}',
} as const satisfies {
  fireBlock: Record<FireBlock, string>;
  reasonLineMs: number;
  blitzOnly: string;
  fire: string;
  target: string;
  burn: string;
  unburn: string;
  shieldUp: string;
  back: string;
  prompt: Record<PowerId, string>;
  cancelled: string;
  fired: string;
  firedAt: string;
  firedSelf: string;
  you: string;
  powersFired: string;
  infoLabel: string;
};

/**
 * Progression words (spec 0015 AC-8, AC-10 to AC-13). `{n}`, `{l}`, `{m}` are numbers, `{name}`
 * an item's name. Item names live in `looks` (the card backs and tables) and `characters`.
 */
export const progressWords = {
  lines: {
    finished: 'Finished',
    place: 'Place',
    win: 'Win',
    chains: 'Chains',
    slams: 'Slams',
    powers: 'Powers',
    /** Spec 0018 AC-6: the reward ad's doubled XP. */
    adBonus: 'Ad bonus',
  },
  /** The multiplier line, Normal and Hard only: `{difficulty}` and `{x}` (1.25, 1.5). */
  multiplier: '{difficulty} ×{x}',
  total: '+{n} XP',
  xp: '{n} XP',
  level: 'Level {l}',
  levelUp: 'Level {l}!',
  toNext: '{n} XP to level {l}',
  unlocked: 'Unlocked',
  kinds: { character: 'Character', cardBack: 'Card back', table: 'Table' },
  equip: 'Equip',
  equipped: 'Equipped',
  use: 'Use {name}',
  inUse: 'Playing as {name}',
  next: 'Next',
  fresh: 'NEW',
  /** The Home badge (AC-10): `{l}` level, `{n}` XP into it, `{m}` XP it needs. */
  badge: 'Level {l}, {n} of {m} XP to the next level, open profile',
  badgeFresh: 'new unlocks',
  /** One screen reader announcement per reveal (AC-8). */
  announce: 'Plus {n} XP. Level {l}.',
  announceUnlock: 'Unlocked {name}.',
  locked: 'Level {l}',
  maxed: 'Everything unlocked. Your level keeps counting.',
  /** The profile screen (AC-11, AC-12). */
  profile: {
    title: 'Profile',
    back: 'Back',
    sections: { level: 'Level', track: 'Unlock track', locker: 'Locker', stats: 'Stats' },
    /** A track row's mark, never color alone: the word carries it. */
    track: { got: 'Got', next: 'Next', later: 'Later' },
    /** A track row's label: `{l}` level, `{mark}`, `{items}` the item names. */
    trackRow: 'Level {l}, {mark}: {items}',
    lockerRows: { cardBack: 'Card backs', table: 'Tables' },
    previewing: 'Previewing',
    /** The mini table's label: `{back}` and `{table}` are the previewed names. */
    preview: 'Preview: {back} card back on the {table} table',
    stats: {
      matches: 'Matches',
      wins: 'Wins',
      winRate: 'Win rate',
      bestChain: 'Best chain',
      slams: 'Slams',
      powersFired: 'Powers fired',
      byCharacter: 'Wins by character',
      none: 'None yet',
      percent: '{n}%',
    },
  },
} as const;

/** Player facing names of the card backs and tables (spec 0015). Colors join in task 6. */
export const lookNames = {
  cardBack: {
    blitz: 'BLITZ!',
    circuit: 'Circuit',
    afterglow: 'Afterglow',
    arcadeToken: 'Arcade Token',
  },
  table: {
    neonGrid: 'Neon Grid',
    rooftop: 'Rooftop',
    deepTide: 'Deep Tide',
    copperLounge: 'Copper Lounge',
  },
} as const;

/**
 * Power feel timings (spec 0008 AC-14, AC-16). The cut in and the landing effect share the
 * `powerFired` budget (1000 ms); the bounce owns `penaltyBounced` (600 ms).
 */
export const powerFx = {
  cutInMs: 500,
  effectMs: 500,
  bounceMs: 600,
  /** The ice shatter, inside the freeze skip's own budget. */
  shatterMs: 300,
  infoHoldMs: 400,
  infoMs: 3000,
  /** Emblem size on the banner, and the overlays' reach past a chip's edge. */
  bannerEmblem: 40,
  overlayPad: 5,
  /** Shards, embers and streamed cells per effect, before the particle budget trims them. */
  shards: 8,
  embers: 10,
  cells: 5,
} as const;

/**
 * Slam-In words (spec 0009 AC-13 to AC-17). Screen reader lines are announced politely.
 * `{ms}` is your reaction time, `{name}` a rival's name.
 */
export const slamWords = {
  slam: 'SLAM!',
  tooSlow: 'Too slow',
  slammed: 'Slammed!',
  skipped: 'Skipped',
  /** The result panel line (AC-17). */
  slams: 'Slams',
  /** Announced once per window when you hold the twin (AC-16). */
  holdTwin: 'Slam window, you hold the twin',
  /** Added to the twin card's label while it can be slammed (AC-16). */
  twin: 'twin',
  /** The twin card's accessibility action (AC-16). */
  action: 'Slam',
  reactMs: '{ms} ms',
  youSlammed: 'You slammed, {ms} milliseconds',
  rivalSlammed: '{name} slammed',
} as const;

/**
 * Slam-In feel (spec 0009 AC-12 to AC-15). The snap and the SLAM! pop share the `slamWon`
 * budget (600 ms); outcome labels hold `labelMs`. Starting values, tuned on device.
 */
export const slamFx = {
  /** The slammed card's trip from the slammer to the pile. */
  snapMs: 240,
  /** "Too slow", "Slammed!" and "Skipped" stay this long. */
  labelMs: 900,
  /** The window ring: its gap past the active color ring, and its stroke (quiet, loud). */
  ringGap: 16,
  ringStroke: [2, 4],
  /** The quiet ring's opacity; the loud ring pulses between these. */
  quietOpacity: 0.35,
  loudPulse: [0.7, 1],
  /** One pulse of the loud ring and the twin, in ms. */
  pulseMs: 300,
  /** Your twin lifts this far (design units) while the window is open. */
  twinLift: 22,
  /** Your held card waits this high above its slot, at this opacity. */
  heldLift: 30,
  heldOpacity: 0.6,
  /** The shockwave ring's reach past the card, and its particle share of the win burst. */
  shockReach: 70,
  shockShare: 0.25,
} as const;

/**
 * Shot Clock look (spec 0010 AC-9 to AC-11): the chip ring, your hand bar and the 3, 2, 1
 * digits. Calm is ink, urgent is `color.ui.warn` plus a thicker stroke and a pulse, so urgency
 * never reads by color alone. Starting values, tuned on device.
 */
export const clockFx = {
  /** The chip ring's gap past the chip's edge, in design units. The stack alert ring sits past it. */
  ringGap: 3,
  /** Ring stroke, calm then urgent. */
  ringStroke: [2, 3.5],
  /** Hand bar height, calm then urgent. */
  barHeight: [4, 7],
  /** The calm stroke's opacity, and the urgent pulse's low and high. */
  calmOpacity: 0.8,
  urgentPulse: [0.45, 1],
  /** One urgent beat, in ms: the pulse follows the time left, so it beats with the deadline. */
  pulseMs: 1000,
  /** The digits' size and their pop in. */
  digitSize: 44,
  digitPopMs: 160,
  digitPopScale: 1.35,
} as const;

/**
 * Hot Potato Bomb look (spec 0011 AC-10 to AC-12): the token on the holder's chip, its fuse ring
 * and 5 to 1 digits, and the heat glow on your hand. `BOMB_DIGITS_MS` (budget.ts) mirrors
 * `digitsMs`. Starting values, tuned on device.
 */
export const bombFx = {
  /** The token's diameter, in design units. */
  tokenSize: 30,
  /** The token's bottom sits this far above the chip's top edge, clear of every chip mark. */
  tokenLift: 14,
  /** The fuse ring's stroke around the token. */
  fuseStroke: 2.5,
  /** The glyph's opacity while the digits show over it. */
  glyphUnderDigits: 0.3,
  /** The digits show at or under this much fuse left, in ms. */
  digitsMs: 5000,
  digitSize: 24,
  /** The heat glow on your hand while you hold the bomb: its strongest opacity. */
  heatOpacity: 0.28,
  /** The heat glow's lowest level, as a share of `heatOpacity` (the pulse's trough). */
  heatFloor: 0.45,
  /** The heat pulse's period: at a full fuse, and at 1 s left. It quickens in between. */
  heatPulseMs: [1200, 300],

  // Feel (spec 0011 AC-10 to AC-12, AC-14)
  /** The token's flight from the discard (a light) or the old holder's chip (a pass). */
  flightMs: 350,
  /** The token's scale as it lands on a chip, settling to 1. */
  landPop: 1.3,
  /** The spark at the fuse's burning end, in design units. */
  sparkSize: 6,
  /** The urgent pulse: the token grows by this share as each second begins. */
  pulseScale: 0.14,
  /** The halo behind the token while urgent: its opacity at a second's end and start. */
  urgentHalo: [0.1, 0.65],
  /** The blast's sparks, as a share of the tier's `particleBudget` (WinBurst caps it). */
  burstShare: 0.5,
  /** The shockwave: how far past the token it reaches, its time and stroke. */
  shockReach: 80,
  shockMs: 450,
  shockStroke: 4,
  /** The white flash over the table: its peak opacity and total time (never over 120 ms). */
  flashOpacity: 0.32,
  flashMs: 120,
  /** The table shake (only when the tier's `screenShake` is on): its size and time. */
  shakePx: 6,
  shakeMs: 250,
  /** Reduce Motion: a static burst glyph at the holder that fades over this long. */
  burstGlyphSize: 64,
  burstGlyphMs: 700,
} as const;

/** Neutrals used for drawing (pure white sprites, transparent fills). Kept here so no other folder holds a color. */
export const neutral = { white: '#ffffff', black: '#000000' } as const;

export const tokens = {
  color,
  symbol,
  type,
  space,
  radius,
  size,
  hand,
  chain,
  opponent,
  cardState,
  playablePulse,
  glow,
  press,
  motion,
  effects,
  jank,
  looks,
  galleryAlt,
  names,
  characters,
  powerWords,
  progressWords,
  lookNames,
  powerFx,
  slamWords,
  slamFx,
  clockFx,
  bombFx,
  toggle,
  neutral,
} as const;
