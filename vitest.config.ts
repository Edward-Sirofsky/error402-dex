import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['packages/*/test/**/*.test.ts'], environment: 'node', css: { include: [/(glass|box|battle)\.css/] } } });
