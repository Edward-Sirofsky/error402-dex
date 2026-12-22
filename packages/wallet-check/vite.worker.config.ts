import { defineConfig } from 'vite';
// Bundles hosting/worker.ts into the one file Cloudflare Pages looks for, next to the built website.
export default defineConfig({ publicDir: false, build: { outDir: 'dist', emptyOutDir: false, target: 'es2023', minify: true,
  lib: { entry: 'hosting/worker.ts', formats: ['es'], fileName: () => '_worker.js' }, rolldownOptions: { output: { codeSplitting: false } } } });
