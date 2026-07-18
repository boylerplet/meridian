import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Nest's DI relies on emitDecoratorMetadata, which esbuild (Vitest's default
// transform) doesn't produce — swc does, so tests get the same decorator
// metadata behavior as the real tsc/nest build.
export default defineConfig({
  test: {
    root: './',
    include: ['tests/**/*.test.ts'],
    globals: true,
  },
  plugins: [swc.vite()],
});
