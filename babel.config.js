// babel.config.js
// BUG-17 FIX: babel-plugin-module-resolver added.
//
// TypeScript paths aliases (@/*) are compile-time only — Metro (the JS bundler)
// doesn't read tsconfig.json. Without this plugin, any import like:
//   import { supabase } from '@/services/supabase'
// compiles fine in TypeScript but throws "module not found" at runtime.
//
// babel-plugin-module-resolver maps @/ → ./src/ at the Babel transform level,
// which is what Metro actually uses. Both TypeScript AND Metro now agree on
// where @/ points.
//
// Install: npx expo install babel-plugin-module-resolver
// (or: npm install --save-dev babel-plugin-module-resolver)
module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      [
        'module-resolver',
        {
          root: ['.'],
          alias: {
            // BUG-17: @/ → ./src/ — matches tsconfig paths exactly
            '@': './src',
          },
          extensions: [
            '.ios.js', '.android.js',
            '.ios.ts', '.android.ts',
            '.ios.tsx', '.android.tsx',
            '.js', '.ts', '.tsx', '.json',
          ],
        },
      ],
    ],
  };
};