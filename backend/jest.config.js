module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  rootDir: '.',
  testRegex: '.*\\.(spec|e2e-spec)\\.ts$',
  setupFilesAfterEnv: [],
  testTimeout: 30000,
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.dto.ts', '!src/main.ts', '!src/**/*.module.ts'],
  // Piso abaixo da cobertura real medida em #13 (rodando com --coverage contra
  // um Postgres descartável) — falha o build em regressão real, sem ser
  // frágil a pequenas oscilações. Ver "npm run test:cov" e o workflow de CI.
  coverageThreshold: {
    global: { statements: 88, branches: 70, functions: 90, lines: 88 },
  },
};
