/* Mistakes in the scripts that only show when that line runs: a name that exists nowhere (a forgotten import), a name in a
   template that the page does not have. Not a style guide. Run: npm run lint */
const globals = require('globals');
const vue = require('eslint-plugin-vue');

const rules = { 'no-undef': 'error', 'no-import-assign': 'error', 'no-const-assign': 'error', 'no-dupe-keys': 'error', 'no-unreachable': 'error', 'no-redeclare': ['error', { builtinGlobals: false }], 'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }] };

module.exports = [
  ...vue.configs['flat/essential'].map(c => ({ ...c, files: ['ui/src/**'] })),
  { files: ['ui/src/**/*.{js,vue}'], languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: globals.browser },
    rules: { ...rules, 'vue/no-undef-properties': 'error', 'vue/no-undef-components': 'error', 'vue/no-unused-properties': 'error', 'vue/multi-word-component-names': 'off' } },
  { files: ['tests/ui/*.js'], languageOptions: { ecmaVersion: 2023, sourceType: 'commonjs', globals: { ...globals.node, ...globals.browser } }, rules },
];
