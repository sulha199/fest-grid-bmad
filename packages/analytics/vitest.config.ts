import { defineConfig, mergeConfig } from 'vitest/config';
import reactConfig from '@festgrid/testing-config/vitest-react';

export default mergeConfig(
  reactConfig,
  // The provider source has JSX and the package tsconfig keeps `jsx: preserve` for Next: compile it for the test.
  defineConfig({ esbuild: { jsx: 'automatic' }, oxc: { jsx: { runtime: 'automatic' } } } as never)
);
