import nodeConfig from '@wearehere/config/eslint.node.mjs';

export default [
  ...nodeConfig,
  {
    rules: {
      // NestJS constructor injection needs value imports for emitDecoratorMetadata.
      '@typescript-eslint/consistent-type-imports': 'off',
    },
  },
];
