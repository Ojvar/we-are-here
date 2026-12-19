import globals from 'globals';
import tseslint from 'typescript-eslint';
import baseConfig, { sharedIgnores, sharedRules } from './eslint.base.mjs';
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  sharedIgnores,
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettier,
  sharedRules,
  {
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.vitest,
      },
    },
  },
);

export { baseConfig };
