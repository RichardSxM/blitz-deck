/* global jest */
// Spec 0003, Configuration required: Reanimated's official Jest mock and a Sentry mock.
// Skia's mock is NOT global: only effects tests load it (`jest.mock` per file),
// so card and UI tests prove they never touch Skia.

// Worklets' and Reanimated's official mocks (Jest has no UI runtime).
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));

// Reanimated 4.7.1's mock still loads its native initializer, which registers a CSS event
// handler on the JS module, and the JS module throws on that call. Make that one hook a no op.
{
  const {
    createJSReanimatedModule,
  } = require('react-native-reanimated/src/ReanimatedModule/js-reanimated/JSReanimated');
  Object.getPrototypeOf(createJSReanimatedModule()).setCSSEventHandler = () => undefined;
}

// Gesture Handler's official Jest setup: the v3 host detector renders as a plain View.
require('react-native-gesture-handler/jestSetup');

jest.mock('@sentry/react-native', () => ({
  init: jest.fn(),
  wrap: (component) => component,
  captureException: jest.fn(() => 'test-event-id'),
  captureMessage: jest.fn(() => 'test-event-id'),
  addBreadcrumb: jest.fn(),
}));

// Spec 0018 AC-1: the ads and purchases services run their fake adapters under Jest. A test of
// the selector itself or of a native adapter unmocks or overrides this.
jest.mock('@/services/adapterChoice', () => ({ chooseAdapter: () => 'fake' }));

// Safe area insets without a native provider (the library's own mock).
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
