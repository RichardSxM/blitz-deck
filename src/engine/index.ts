// Public engine API (spec 0002). `ui/` and `render/` may import types and `cardOf` only;
// moves reach `apply` through the match runner (spec 0001, rule 2).

export { apply } from './apply';
export { cardOf, COLORS, CARD_COUNT, CLASSIC_DECK_SIZE, deckFor, handPoints } from './cards';
export { CHARACTER_IDS, CHARACTERS, isCharacterId, powerOf, rotateCharacters } from './characters';
export { createMatch } from './create';
export { nextDeadline } from './deadline';
export { deriveSeed, nextFloat, nextU32, randInt, seedRng, shuffle } from './rng';
export { resolveRules } from './ruleset';
export { burnLimit } from './rules/powers/wildfire';
export { slamTwin } from './rules/slam';
export { builtTwists } from './rules/twists';
export { randomPolicy, simulate } from './simulate';
export type { SimulateOptions, SimulateResult } from './simulate';
export { ENGINE_VERSION } from './version';
export { chainNext, legalPlays, view } from './view';
export { ERROR_CODES } from './errors';
export type * from './types';
