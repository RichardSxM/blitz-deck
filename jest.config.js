// https://docs.expo.dev/develop/unit-testing/
/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  transformIgnorePatterns: [
    'node_modules/(?!(.pnpm|(jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|react-native-svg|standard-navigation))',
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
