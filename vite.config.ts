/**
 * The browser build.
 *
 * `data/` is copied into `dist/data/` by a tiny plugin rather than bundled into
 * the JavaScript. The snapshots are evidence a judge can fetch and inspect, so
 * they should stay readable files with stable URLs (`/data/index.json`,
 * `/data/snapshots/{pool}/{date}.json`), not opaque chunks inside a module.
 *
 * In dev, Vite serves files under the project root, so the same `/data/...` URLs
 * work without the copy step. The plugin only runs for `vite build`.
 *
 * `emptyOutDir: false` matters: `dist/` also holds `engine.mjs` from
 * `npm run build:engine`, and a web build must not delete the verifier bundle.
 *
 * ## Why `devApi()` is in the plugin list
 *
 * Without it, `vite dev` has no `/api/` route at all, and a request to
 * `/api/market/pool` is resolved as a **file** — `api/market/pool.ts` — and served
 * as JavaScript source with a 200. Every market screen then reported "the market
 * service returned a response that is not JSON". See `scripts/lib/dev-api.mjs`.
 */
import { cpSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import type { Plugin } from "vite";

import { devApi } from "./scripts/lib/dev-api.mjs";

const DATA_DIR = fileURLToPath(new URL("data", import.meta.url));
const BUILD_DATA_DIR = fileURLToPath(new URL("dist/data", import.meta.url));

function copySnapshots(): Plugin {
  return {
    name: "ambang-copy-snapshots",
    apply: "build",
    closeBundle() {
      if (existsSync(DATA_DIR)) {
        cpSync(DATA_DIR, BUILD_DATA_DIR, { recursive: true });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), copySnapshots(), devApi()],
  build: {
    outDir: "dist",
    emptyOutDir: false,
  },
});
