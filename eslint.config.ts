import js from '@eslint/js';
import nextVitals from 'eslint-config-next/core-web-vitals';
import prettier from 'eslint-config-prettier';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig([
  globalIgnores([
    'my-rules/**',
    '**/dist/**',
    '**/.next/**',
    '**/.turbo/**',
    '**/.expo/**',
    '**/coverage/**',
    'packages/database/src/generated/**',
    '**/next-env.d.ts',
  ]),
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    extends: [nextVitals],
    settings: { next: { rootDir: 'apps/web' } },
  },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      'no-console': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      // NestJS modules are empty classes that carry only a decorator.
      '@typescript-eslint/no-extraneous-class': 'off',
    },
  },
  prettier,
]);
