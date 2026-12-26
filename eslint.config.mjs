import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import react from 'eslint-plugin-react'
import jsxA11y from 'eslint-plugin-jsx-a11y'

export default [
  { ignores: ['dist'] },
  {
    files: ['**/*.{js,jsx}'],
    // the a11y rules run in eslint.a11y.config.mjs; their disable comments are not "unused" here
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    languageOptions: {
      ecmaVersion: 'latest',
      globals: {
        ...globals.browser,
        ...globals.node
      },
      parserOptions: {
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    plugins: {
      react,
      'jsx-a11y': jsxA11y,   // registered only so the // eslint-disable comments for its rules resolve; the rules run in lint:a11y
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...js.configs.recommended.rules,
      // The two classic hooks rules, set explicitly. eslint-plugin-react-hooks 7's `recommended` preset also switches on ~14 React-Compiler
      // rules (set-state-in-effect, refs, static-components, immutability, purity …): they add 79 findings to this code base. They are
      // readiness hints for the optional React Compiler, not bugs, so they are NOT enabled here (see docs/dependency-upgrade-2026-12.md).
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      // a component used only as <Component /> counts as used (without these two rules every JSX import is reported as unused)
      'react/jsx-uses-vars': 'error',
      'react/jsx-uses-react': 'error',
      'no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_' }],
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
]
