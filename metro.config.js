// Sentry's Expo Metro config wraps expo/metro-config and adds Debug IDs to bundles,
// so release stack traces map back to source.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

module.exports = getSentryExpoConfig(__dirname);
