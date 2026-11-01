/** @type {import('jest').Config} */
const common = {
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  modulePathIgnorePatterns: ['<rootDir>/.worktrees/'],
};

module.exports = {
  projects: [
    {
      ...common,
      displayName: 'domain',
      testEnvironment: 'node',
      transform: { '^.+\\.[jt]sx?$': 'babel-jest' },
      testMatch: [
        '<rootDir>/src/domain/**/*.test.ts',
        '<rootDir>/src/application/**/*.test.ts',
        '<rootDir>/scripts/**/*.test.ts',
      ],
    },
    {
      ...common,
      displayName: 'ui',
      preset: 'jest-expo/ios',
      resolver: 'react-native-reanimated/jest/resolver',
      testMatch: [
        '<rootDir>/src/ui/**/*.test.ts?(x)',
        '<rootDir>/src/app/**/*.test.ts?(x)',
        '<rootDir>/src/adapters/**/*.test.ts?(x)',
        '<rootDir>/src/bootstrap/**/*.test.ts?(x)',
        '<rootDir>/src/state/**/*.test.ts?(x)',
        '<rootDir>/modules/**/src/**/*.test.ts?(x)',
      ],
    },
  ],
  collectCoverageFrom: [
    'src/domain/**/*.ts',
    'src/application/**/*.ts',
    '!src/**/index.ts',
    '!src/**/*.test.ts',
    '!src/domain/testing/**',
  ],
  coverageThreshold: {
    './src/domain/': { branches: 90, functions: 95, lines: 95, statements: 95 },
    './src/application/': { branches: 85, functions: 90, lines: 90, statements: 90 },
  },
};
