// https://docs.expo.dev/develop/unit-testing/
/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  setupFiles: ['<rootDir>/jest.setup.js'],
  // Reanimated 4 / worklets: resolve the web (non native) worklets runtime under Jest.
  resolver: 'react-native-worklets/jest/resolver',
  transformIgnorePatterns: [
    'node_modules/(?!(.pnpm|(jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|react-native-svg|standard-navigation|phosphor-react-native))',
  ],
  testPathIgnorePatterns: [
    '/node_modules/',
    '/.expo/',
    '/ios/',
    '/android/',
    '/e2e/',
    '/__tests__/support/',
    // Installed agent skills ship their own tests; they are not part of this app.
    '/.agents/',
    '/.claude/',
  ],
};
