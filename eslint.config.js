const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const noHardcodedStyleTokens = require('./eslint-rules/no-hardcoded-style-tokens');

module.exports = defineConfig([
  expoConfig,
  {
    // supabase/functions is Deno code (URL / npm: imports), checked by the Supabase deploy.
    ignores: ['dist/*', 'web/**', 'supabase/functions/**', 'modules/*/build/**'],
  },
  {
    plugins: {
      'rep-royale': { rules: { 'no-hardcoded-style-tokens': noHardcodedStyleTokens } },
    },
    rules: {
      'rep-royale/no-hardcoded-style-tokens': 'error',
      // A web (HTML) rule: React Native <Text> renders quotes and apostrophes literally.
      'react/no-unescaped-entities': 'off',
      // React Compiler diagnostics. The app does not use the React Compiler, so these are
      // shown as warnings (things to clean up) rather than failing CI. Make them errors
      // again before turning the compiler on (expo.experiments.reactCompiler).
      'react-hooks/purity': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/globals': 'warn',
      'react-hooks/immutability': 'warn',
    },
  },
]);
