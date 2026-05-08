// babel.config.js
// Standard Expo Babel config. Required for Metro bundler to process TypeScript.
module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      // Required for Expo Router file-based navigation
      'expo-router/babel',
    ],
  };
};