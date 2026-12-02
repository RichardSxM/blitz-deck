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
  prettierConfig,
]);
