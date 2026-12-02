import Constants from 'expo-constants';

/** The build variant from `app.config.ts` (`extra.appVariant`). */
export const appVariant = String(Constants.expoConfig?.extra?.appVariant ?? 'development');

/** Dev only tools (the dev peek, the jank readout) are stripped when this is true. */
export const isProduction = appVariant === 'production';
