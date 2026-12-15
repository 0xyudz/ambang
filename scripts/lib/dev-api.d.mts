/**
 * Types for the development API plugin.
 *
 * The plugin is a `.mjs` file because `vite.config.ts` is loaded by Vite's own config
 * bundler, which does not type-check what it imports — and because every other build script
 * in this repository is `.mjs` and held to the 400-line script budget rather than the
 * 150-line source budget. TypeScript still has to know its shape, or `tsc --noEmit` fails on
 * the import in `vite.config.ts`, so the declaration lives beside it.
 *
 * Only the plugin factory is exported. The internals are deliberately not declared: they are
 * implementation detail of a dev-only server middleware, and exporting their types would
 * invite a caller to reach into them.
 */
import type { Plugin } from "vite";

/** The Vite plugin that serves `/api/*` from the real `api/` handlers in dev. */
export function devApi(): Plugin;
