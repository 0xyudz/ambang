/**
 * Type declarations for the architecture checker's helper modules.
 *
 * `scripts/lib/*.mjs` are plain ESM with no build step, so TypeScript has no
 * types for them. The alternative would be `allowJs` plus `checkJs` across the
 * whole repo, or loosening `strict` — both would weaken the compiler for every
 * real source file just to type two scripts.
 *
 * Declaring the surface here keeps `strict` intact everywhere and gives the
 * test suite a typed contract to assert against. If a helper changes shape, the
 * declaration must change with it, which is the point.
 */

declare module "*/arch-scan.mjs" {
  export function listFiles(root: string, extension: string, relativeTo?: string): string[];
  export function readSource(root: string, relativePath: string): string;
  export function countCodeLines(source: string): number;
  export function extractImportSpecifiers(source: string): string[];
}

declare module "*/arch-rules.mjs" {
  export type ForbiddenRule = { readonly pattern: RegExp; readonly reason: string };

  export const CORE_FORBIDDEN: readonly ForbiddenRule[];
  export const ADAPTERS_FORBIDDEN: readonly ForbiddenRule[];
  export const APP_FORBIDDEN: readonly ForbiddenRule[];

  export const LAYER_RULES: readonly {
    readonly layer: string;
    readonly forbidden: readonly ForbiddenRule[];
  }[];

  export const SIZE_LIMITS: {
    readonly source: number;
    readonly tests: number;
    readonly scripts: number;
  };
  export const COVERED_ROOTS: readonly string[];

  export function limitFor(relativePath: string): number;
  export function isTypeOnlyPath(relativePath: string): boolean;
  export function expectedTestPath(sourceRelativePath: string): string;
}
