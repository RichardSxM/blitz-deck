// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier/flat');

const { allExtensions } = require('eslint-config-expo/flat/utils/extensions.js');

// Spec 0001, rule 1 (engine purity) and rule 2 (import direction).
const PURE_MESSAGE =
  'src/engine and src/bots are pure TypeScript: import only from engine/ or bots/ (spec 0001, rule 1).';
const MATCH_MESSAGE =
  'src/match never imports render/, ui/ or app/ (spec 0001, rule 2). Expose state the UI reads instead.';
const BOTS_MESSAGE =
  'render/ and ui/ never import bots/ (spec 0001, rule 2). Bots talk to the match runner only.';
const APPLY_MESSAGE =
  'render/ and ui/ never call apply directly (spec 0001, rule 2). Send moves through the match runner.';
const CLOCK_MESSAGE =
  'The engine is deterministic (spec 0001, rule 1). Take time as an input; the match runner owns clocks and timers.';

// Spec 0017 AC-6: analytics goes through one service and its typed catalogue.
const POSTHOG_PATH = {
  name: 'posthog-react-native',
  message:
    'Only src/services/analytics.ts imports posthog-react-native (spec 0017, AC-6). Call track() or screen() from @/services/analytics.',
};

// Spec 0018 AC-1: each ad and store SDK stays inside its one service.
const ADS_PATH = {
  name: 'react-native-google-mobile-ads',
  message:
    'Only src/services/ads.ts imports react-native-google-mobile-ads (spec 0018, AC-1). Use @/services/ads.',
};
const IAP_PATH = {
  name: 'expo-iap',
  message:
    'Only src/services/purchases.ts imports expo-iap (spec 0018, AC-1). Use @/services/purchases.',
};
const SDK_PATHS = [POSTHOG_PATH, ADS_PATH, IAP_PATH];
/** Each SDK's own service (and its tests) may import that SDK, and only that one. */
const SDK_HOMES = [
  {
    files: ['src/services/analytics.ts', 'src/services/__tests__/analytics*.test.ts'],
    own: POSTHOG_PATH,
  },
  { files: ['src/services/ads.ts', 'src/services/__tests__/ads*.test.ts'], own: ADS_PATH },
  {
    files: ['src/services/purchases.ts', 'src/services/__tests__/purchases*.test.ts'],
    own: IAP_PATH,
  },
];

const COLOR_MESSAGE =
  'Colors live only in src/ui/theme (spec 0003). Use a token from @/ui/theme instead of a color literal.';

const NAMED_COLORS = [
  'white',
  'black',
  'red',
  'green',
  'blue',
  'yellow',
  'orange',
  'purple',
  'pink',
  'gray',
  'grey',
  'cyan',
  'magenta',
];

/** AST selectors for hex, rgb/rgba/hsl/hsla and named color literals (spec 0003, Key invariants). */
function colorLiteralSelectors() {
  const hex = '/^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/';
  const fn = '/^(?:rgb|rgba|hsl|hsla|RGB|RGBA|HSL|HSLA)\\(/';
  const named = `/^(?:${NAMED_COLORS.join('|')})$/`;
  return [
    `Literal[value=${hex}]`,
    `Literal[value=${fn}]`,
    `Literal[value=${named}]`,
    `TemplateElement[value.raw=${hex}]`,
    `TemplateElement[value.raw=${fn}]`,
  ];
}

// The only package engine and bot tests may import beyond engine/ and bots/ (spec 0002 names it).
const PURE_TEST_LIBS = ['fast-check'];

function restrictedZones(pureExtras = []) {
  const pureExcept = ['./src/engine', './src/bots', ...pureExtras];
  return [
    { target: './src/engine', from: '.', except: pureExcept, message: PURE_MESSAGE },
    { target: './src/bots', from: '.', except: pureExcept, message: PURE_MESSAGE },
    {
      target: './src/match',
      from: ['./src/render', './src/ui', './src/app'],
      message: MATCH_MESSAGE,
    },
    { target: ['./src/render', './src/ui'], from: './src/bots', message: BOTS_MESSAGE },
  ];
}

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', '.expo/*', 'ios/*', 'android/*', '.agents/*', '.claude/*', 'expo-env.d.ts'],
  },
  {
    // Resolve the `@/` alias so the folder rules below also catch alias imports.
    settings: {
      'import/resolver': {
        typescript: { project: './tsconfig.json' },
        node: { extensions: allExtensions },
      },
    },
  },
  {
    files: ['src/**/*.{js,jsx,ts,tsx}'],
    rules: { 'import/no-restricted-paths': ['error', { zones: restrictedZones() }] },
  },
  {
    // Spec 0017 AC-6, spec 0018 AC-1: each SDK stays inside its service (and its own tests). The
    // render/ui block below repeats the paths, because a later config's rule options replace these.
    files: ['**/*.{js,jsx,ts,tsx}'],
    ignores: SDK_HOMES.flatMap((home) => home.files),
    rules: { 'no-restricted-imports': ['error', { paths: SDK_PATHS }] },
  },
  ...SDK_HOMES.map((home) => ({
    files: home.files,
    rules: {
      'no-restricted-imports': ['error', { paths: SDK_PATHS.filter((path) => path !== home.own) }],
    },
  })),
  {
    // Engine purity: no packages, no wall clock, no timers, no unseeded randomness.
    files: ['src/engine/**/*.{js,jsx,ts,tsx}', 'src/bots/**/*.{js,jsx,ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ regex: '^(?!\\.{1,2}/|@/(engine|bots)(/|$))', message: PURE_MESSAGE }] },
      ],
      'no-restricted-globals': [
        'error',
        ...[
          'Date',
          'performance',
          'setTimeout',
          'setInterval',
          'setImmediate',
          'clearTimeout',
          'clearInterval',
          'clearImmediate',
          'requestAnimationFrame',
          'cancelAnimationFrame',
          'requestIdleCallback',
          'queueMicrotask',
        ].map((name) => ({ name, message: CLOCK_MESSAGE })),
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message: 'Use the seeded PRNG in src/engine (spec 0001, rule 1).',
        },
      ],
    },
  },
  {
    // Engine and bot tests: the same purity rules, plus the property test library only.
    // The clock, timer and Math.random bans above still apply, so tests stay deterministic.
    files: ['src/engine/**/__tests__/**/*.{ts,tsx}', 'src/bots/**/__tests__/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: `^(?!\\.{1,2}/|@/(engine|bots)(/|$)|(${PURE_TEST_LIBS.join('|')})$)`,
              message: PURE_MESSAGE,
            },
          ],
        },
      ],
      'import/no-restricted-paths': [
        'error',
        { zones: restrictedZones(PURE_TEST_LIBS.map((lib) => `./node_modules/${lib}`)) },
      ],
    },
  },
  {
    // Moves go through the runner, never straight into the engine.
    files: ['src/render/**/*.{js,jsx,ts,tsx}', 'src/ui/**/*.{js,jsx,ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: SDK_PATHS,
          patterns: [
            {
              regex: '^(@/|(\\.\\./)+)engine(/|$)',
              importNames: ['apply'],
              message: APPLY_MESSAGE,
            },
          ],
        },
      ],
    },
  },
  {
    // Spec 0003, invariant "Colors live only in src/ui/theme/": no hex, rgb or hsl literals
    // and no named colors in UI code. `transparent` is allowed. Read colors from `@/ui/theme`.
    files: [
      'src/ui/**/*.{js,jsx,ts,tsx}',
      'src/render/**/*.{js,jsx,ts,tsx}',
      'src/app/**/*.{js,jsx,ts,tsx}',
    ],
    ignores: ['src/ui/theme/**', 'src/render/spike/**', '**/__tests__/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...colorLiteralSelectors().map((selector) => ({ selector, message: COLOR_MESSAGE })),
      ],
    },
  },
  prettierConfig,
]);
