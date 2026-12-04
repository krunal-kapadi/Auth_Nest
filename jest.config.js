/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: 'tsconfig.eslint.json' }],
  },
  roots: ['<rootDir>/src/auth-kit', '<rootDir>/example-app'],
  testMatch: ['**/*.spec.ts', '**/*.e2e-spec.ts'],
  moduleNameMapper: {
    '^@myscope/nestjs-auth-kit$': '<rootDir>/src/auth-kit/index.ts',
    '^@myscope/nestjs-auth-kit/migrations$': '<rootDir>/src/auth-kit/migrations/index.ts',
  },
  collectCoverageFrom: [
    'src/auth-kit/**/*.ts',
    '!src/auth-kit/**/*.spec.ts',
    '!src/auth-kit/index.ts',
    '!src/auth-kit/migrations/*.ts',
    '!src/auth-kit/**/*.dto.ts',
    '!src/auth-kit/**/*.entity.ts',
  ],
  coverageThreshold: {
    global: {
      lines: 70,
      branches: 55,
    },
  },
};
