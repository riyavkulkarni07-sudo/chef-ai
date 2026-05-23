// metro.config.js
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Stub out @opentelemetry/api — it's a Supabase peer dependency that
// doesn't exist in React Native. Pointing it to an empty module prevents
// the "Unable to resolve" bundling error.
config.resolver.extraNodeModules = {
  ...config.resolver.extraNodeModules,
  '@opentelemetry/api': require.resolve('./shims/opentelemetry-stub.js'),
};

module.exports = config;