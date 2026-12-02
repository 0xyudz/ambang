/**
 * Lets `.mjs` scripts import the repository's TypeScript modules.
 *
 * Node 24 strips types from `.ts` files on its own, but it does **not** rewrite
 * a `.js` specifier to `.ts`. Every module in this repo imports its neighbours
 * as `./x.js` (required by `moduleResolution: "bundler"` and by `isolatedModules`),
 * so `import { digestWith } from "../core/hash/digest.ts"` fails one hop later
 * with `ERR_MODULE_NOT_FOUND: .../canonicalize.js`. Measured, not assumed:
 *
 *     node scripts/__probe.mjs
 *     Error [ERR_MODULE_NOT_FOUND]: Cannot find module '.../core/hash/canonicalize.js'
 *
 * This hook closes that gap in one place. It only intervenes when the requested
 * `.js` file does **not** exist and a sibling `.ts` does, so a real `.js` file
 * always wins and nothing is silently redirected.
 *
 * ## Why a preload instead of a call inside the script
 *
 * `registerHooks` affects imports resolved *after* it runs. Static imports are
 * hoisted and linked before any statement in the importing module executes, so
 * calling it at the top of `snapshot.mjs` would be too late. Hence:
 *
 *     node --import ./scripts/lib/ts-resolve.mjs scripts/snapshot.mjs
 *
 * That line lives in `package.json` under `npm run snapshot`, so the flag is
 * not something a person has to remember.
 *
 * Vitest resolves these specifiers itself and needs none of this; the hook is
 * only for plain `node`.
 */
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

/**
 * Returns the URL of a sibling `.ts` file when `specifier` is a relative `.js`
 * import whose target is missing, or `null` when the request should be left
 * exactly as written.
 */
function typescriptCandidate(specifier, parentURL) {
  if (!specifier.startsWith(".") || !specifier.endsWith(".js")) return null;

  try {
    const requested = new URL(specifier, parentURL);
    if (existsSync(fileURLToPath(requested))) return null;

    const candidate = new URL(`${specifier.slice(0, -".js".length)}.ts`, parentURL);
    return existsSync(fileURLToPath(candidate)) ? candidate.href : null;
  } catch {
    // A specifier that cannot be turned into a URL is not ours to interpret.
    // Returning null hands it back to Node, which will report the real problem.
    return null;
  }
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    const candidate = typescriptCandidate(specifier, context.parentURL);
    return nextResolve(candidate ?? specifier, context);
  },
});
