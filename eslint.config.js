// @ts-check
const { defineConfig, globalIgnores } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const tseslint = require('typescript-eslint');
const prettier = require('eslint-config-prettier');

const forbiddenInPureCode = [
  {
    group: ['react', 'react/*', 'react-native', 'react-native/*', 'expo', 'expo-*', '@expo/*'],
    message: 'Le domaine et la couche application sont du TypeScript pur : passe par un port.',
  },
  {
    group: ['@/ui/*', '@/adapters/*', '@/app/*', '**/modules/*'],
    message: 'Le domaine ne dépend d’aucune couche externe.',
  },
];

module.exports = defineConfig([
  globalIgnores([
    'dist/*',
    'android/*',
    'ios/*',
    '.expo/*',
    'coverage/*',
    '.worktrees/*',
    'modules/*/build/*',
    'assets/data/*',
  ]),
  expoConfig,
  tseslint.configs.strict,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      eqeqeq: ['error', 'always'],
    },
  },
  {
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: forbiddenInPureCode }],
      'no-restricted-globals': [
        'error',
        { name: 'Date', message: 'Injecte l’heure (now: number) au lieu de lire l’horloge.' },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Le domaine doit rester déterministe.' },
      ],
    },
  },
  {
    files: ['src/application/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [forbiddenInPureCode[0]] }],
    },
  },
  {
    files: ['**/*.test.ts', '**/*.test.tsx'],
    rules: { 'no-restricted-globals': 'off' },
  },
  {
    files: [
      '*.config.js',
      'babel.config.js',
      'scripts/**/*.js',
      'modules/*/plugin/**/*.js',
      'modules/*/app.plugin.js',
    ],
    languageOptions: {
      globals: {
        __dirname: 'readonly',
        require: 'readonly',
        module: 'writable',
        process: 'readonly',
      },
    },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  prettier,
]);
