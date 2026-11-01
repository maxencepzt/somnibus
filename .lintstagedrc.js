module.exports = {
  '*.{ts,tsx,js}': [
    'eslint --fix --max-warnings=0',
    'prettier --write',
    () => 'npm run typecheck',
    'jest --bail --findRelatedTests --passWithNoTests',
  ],
  '*.{json,md,yml,yaml}': ['prettier --write'],
};
