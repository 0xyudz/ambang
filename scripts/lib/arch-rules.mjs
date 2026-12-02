/**
 * The architecture rules, as data.
 *
 * Each rule is one claim about the codebase. Keeping them declarative means the
 * runner in `check-arch.mjs` has no knowledge of any specific rule, and adding
 * a fence is a data edit rather than a control-flow edit.
 */

/**
 * `core/` must stay pure. These are the specifiers that break that promise.
 * Matching is on the whole specifier, not a substring: `./path-utils.js` is a
 * legitimate relative import and must not trip a rule about `path`.
 */
export const CORE_FORBIDDEN = [
  { pattern: /^node:/, reason: "node built-in" },
  { pattern: /^fs(\/|$)/, reason: "node built-in" },
  { pattern: /^path(\/|$)/, reason: "node built-in" },
  { pattern: /^crypto(\/|$)/, reason: "node built-in" },
  { pattern: /^axios$/, reason: "HTTP client" },
  { pattern: /^@solana\//, reason: "Solana SDK" },
  { pattern: /^@coingecko\//, reason: "Coingecko SDK" },
  { pattern: /(^|\/)(adapters|application|app|scripts)\//, reason: "upper layer" },
  {
    // Matches `../utils`, `../utils/index.js`, and `../../helpers/format`.
    // Anchoring only at the end would miss the `utils/index.js` form, which is
    // the shape a real god-file import actually takes.
    pattern: /(^|\/)(utils|helpers|misc|common|shared)(\/|$|\.js$)/,
    reason: "banned god-file name",
  },
];

/** `adapters/` may use I/O, but may not reach up. */
export const ADAPTERS_FORBIDDEN = [
  { pattern: /(^|\/)application\//, reason: "upper layer (application)" },
  { pattern: /(^|\/)app\//, reason: "upper layer (app)" },
];

/** The browser bundle must never hold the API key or a Node API. */
export const APP_FORBIDDEN = [
  { pattern: /(^|\/)adapters\/coingecko\//, reason: "Coingecko adapter (would leak the key)" },
  { pattern: /(^|\/)scripts\//, reason: "scripts/" },
  { pattern: /^node:/, reason: "node built-in" },
];

/** Layer directory -> rules that apply to files inside it. */
export const LAYER_RULES = [
  { layer: "core", forbidden: CORE_FORBIDDEN },
  { layer: "adapters", forbidden: ADAPTERS_FORBIDDEN },
  { layer: "app", forbidden: APP_FORBIDDEN },
];

/**
 * Size limits, mirroring `eslint.config.js` exactly.
 *
 * `tests/` gets 400 because `eslint.config.js` gives it 400: tests are linear
 * by nature (arrange, act, assert, repeat) and the 150-line cap is a
 * readability budget for branching code, not for a list of cases.
 *
 * The first version of this checker applied 150 to everything and rejected a
 * 161-line test file that the linter accepted. A checker that disagrees with the
 * linter is worse than no checker: it trains the reader to ignore it.
 */
export const SIZE_LIMITS = {
  source: 150,
  tests: 400,
  scripts: 400,
};

/** Picks the limit ESLint would apply to a given repo-relative path. */
export function limitFor(relativePath) {
  if (relativePath.startsWith("tests/")) return SIZE_LIMITS.tests;
  if (relativePath.endsWith(".mjs")) return SIZE_LIMITS.scripts;
  return SIZE_LIMITS.source;
}

/**
 * `core/types/` is exempt from the test requirement because those files declare
 * types only, and `tsc` verifies a type declaration. Anything under `core/`
 * that is not a type file must have a test.
 *
 * `config/` is held to the same standard even though it is not the pure domain:
 * it holds the validation logic that decides whether every number in the
 * product is trustworthy. An untested validator is a validator nobody has shown
 * to reject anything.
 */
export function isTypeOnlyPath(relativePath) {
  return relativePath.startsWith("core/types/");
}

/** Directories whose logic must be covered by a test. */
export const COVERED_ROOTS = ["core", "config"];

/**
 * `core/engine/il/constant-product.ts` -> `tests/unit/il/constant-product.test.ts`
 * `config/load-config.ts`              -> `tests/unit/config/load-config.test.ts`
 *
 * `core/types/` is stripped of its `types/` segment because those files are
 * exempt anyway; everything else keeps its folder so the test tree mirrors the
 * source tree.
 */
export function expectedTestPath(sourceRelativePath) {
  const withoutExtension = sourceRelativePath.replace(/\.ts$/, ".test.ts");
  if (withoutExtension.startsWith("core/types/")) {
    return `tests/unit/${withoutExtension.replace(/^core\/types\//, "")}`;
  }
  return `tests/unit/${withoutExtension.replace(/^core\//, "")}`;
}
