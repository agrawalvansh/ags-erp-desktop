// Accessibility lint for the React screens.   npm run lint:a11y
// (The general `npm run lint` is separate. This one only checks accessibility, and tests/unit/a11yGuard.test.js runs it,
//  so a new unlabeled control, a clickable <div> or a badly-built dialog fails `npm test`.)
import jsxA11y from 'eslint-plugin-jsx-a11y'
import reactHooks from 'eslint-plugin-react-hooks'

export default [
  { ignores: ['dist'] },
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } } },
    // react-hooks is loaded only so that the existing "eslint-disable react-hooks/..." comments resolve; its rules are off here
    plugins: { 'jsx-a11y': jsxA11y, 'react-hooks': reactHooks },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      ...jsxA11y.flatConfigs.recommended.rules,
      // a label may hold its text two or three elements deep (icon + title + hint); the label still wraps the control
      'jsx-a11y/label-has-associated-control': ['error', { depth: 3 }],
      // buttons / links must have text or an aria-label (table cells and plain inputs are checked by their own rules)
      'jsx-a11y/control-has-associated-label': ['error', {
        ignoreElements: ['td', 'th', 'audio', 'canvas', 'embed', 'input', 'textarea', 'tr', 'video'],
        ignoreRoles: ['grid', 'listbox', 'menu', 'menubar', 'radiogroup', 'row', 'tablist', 'toolbar', 'tree', 'treegrid'],
        includeRoles: ['alert', 'dialog'],
      }],
      'jsx-a11y/no-autofocus': 'error',
      'jsx-a11y/no-redundant-roles': 'error',
      'jsx-a11y/anchor-ambiguous-text': 'error',
      'jsx-a11y/lang': 'error',
    },
  },
]
