/**
 * Builds the engine as a single dependency-free ES module for the verifier.
 *
 * `scripts/verify.mjs` must run with plain `node` on a judge's machine, which
 * means it cannot import `.ts` files and cannot use `tsx` (a dependency, and a
 * judge may be offline). So the engine is prebuilt into `dist/engine.mjs` by
 * `npm run build:engine`, and the verifier refuses to run without it.
 *
 * `emptyOutDir: false` matters: `dist/` also holds the web build, and building
 * the engine must not delete it. `node:` built-ins are external because the
 * verifier runs on Node and the bundle should not try to polyfill `crypto`.
 */
import { defineConfig } from "vite";

export default defineConfig({
  build: {
    lib: {
      entry: "application/engine-entry.ts",
      formats: ["es"],
      fileName: () => "engine.mjs",
    },
    outDir: "dist",
    emptyOutDir: false,
    target: "node20",
    minify: false,
    rollupOptions: {
      external: [/^node:/],
    },
  },
});
