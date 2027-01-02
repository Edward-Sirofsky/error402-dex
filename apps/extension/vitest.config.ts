import { defineConfig } from 'vitest/config';
// @ts-expect-error plain JavaScript, shared with build.mjs
import { constants, LIBRARIES, swapParts } from './swap.mjs';
export default defineConfig({ define: constants(true), plugins: [swapParts()], resolve: { dedupe: LIBRARIES }, test: { include: ['test/**/*.test.ts'], environment: 'node', setupFiles: ['test/browser.ts'] } });
