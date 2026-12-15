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

/**
 * `api/` is the serverless entrypoint layer, and it may only delegate.
 *
 * ## Why this needed a rule rather than a comment
 *
 * All three files under `api/` carried a doc comment saying "everything it does is delegate"
 * and "any logic written here would be the one part of the product with no type check and no
 * test". Measured, both halves were only half true:
 *
 *   - `check-arch.mjs` never scanned `api/`, so nothing stopped the next edit from putting the
 *     decision *in* the entrypoint. The comment named a fence that did not exist.
 *   - `api/` was absent from `tsconfig.json`'s include list, so the claim "no type check" was
 *     accurate — and it was a hole rather than a design choice, since the files typecheck
 *     cleanly when included (measured: `tsc --noEmit` with `api` added exits 0).
 *
 * Both are now closed: `api/` is in `tsconfig`, and the rule below is mechanical.
 *
 * ## What "delegate" means, precisely
 *
 * Every **value** import in `api/` must resolve into `application/`. That is the layer that
 * holds the decision, is typechecked, and is driven by tests. A value import of `core/`,
 * `adapters/`, `app/`, `scripts/` or `config/` would put logic or I/O in the one place the
 * repository cannot exercise — so it is refused rather than reviewed.
 *
 * Type-only imports are exempt for the same reason as the simulation boundary: a type is
 * erased before anything runs, so `import type { Response }` cannot make a decision. The
 * scanner distinguishes them (`extractValueImportSpecifiers`).
 */
export const API_FORBIDDEN = [
  {
    pattern: /(^|\/)(core|adapters|app|scripts|config)\//,
    reason: "api/ delegates to application/; the decision belongs in a layer that is tested",
  },
  {
    pattern: /(^|\/)application\/run-simulation(\.js)?$/,
    reason: "the simulation use case (the entrypoint calls the HTTP handler, not the use case)",
  },
];

/**
 * The browser may not reach the code that decides or records a run.
 *
 * ## Why this is a fence and not a convention
 *
 * WS-1's claim is that the browser is not the simulation authority. The claim
 * holds only while the two modules that *are* the authority stay unreachable from
 * `app/`:
 *
 *   - `application/run-simulation` — the use case that authorizes and simulates;
 *   - `application/build-receipt` — the one place a receipt is minted.
 *
 * Neither has an exemption, and neither should ever get one. A receipt is the
 * artifact a reader relies on; if the browser can mint one, the boundary is
 * decorative no matter how good the server is.
 *
 * ## Why the pure engine is treated differently
 *
 * `core/engine/simulate` produces a `SimulateOutput` and nothing else. It cannot
 * mint a receipt — `buildIssuanceReceipt` requires an `Authorization`, and only
 * `classify` produces one — so reaching the engine yields numbers without a
 * claim. That is a much smaller concern than issuance, and it is what the Judge
 * Lab genuinely needs: `check-fee` sweeps 99 widths twice to show a reader that
 * costs flip the sign of net, which is ~200 round trips if pushed to the server.
 *
 * So the engine is allowed in a **named** set of files, and the exemption is not
 * free: every allowlisted file must also import `require-run`, so the mechanical
 * check proves the demonstration is gated rather than merely asserting it. A new
 * screen that wants the engine must be added to this list and must gate, which is
 * a visible edit to a named constant rather than a permission inherited by
 * proximity.
 *
 * ## Why type-only imports are allowed
 *
 * `ResultCard` needs the `Receipt` *type* to declare its prop, and a type is
 * erased before anything runs: importing it cannot mint anything. The scanner
 * cannot tell `import type` from a value import (see `extractImportSpecifiers`),
 * so the check re-reads each file and asks whether the import that named the
 * module was type-only.
 */
export const SIMULATION_BOUNDARY = {
  /**
   * Modules the browser must never reach for a value, with no exemptions.
   *
   * These are the authorization and issuance paths. There is no demonstration
   * that justifies reaching them from a client, so there is no list to add to.
   */
  issuance: [
    { pattern: /(^|\/)application\/run-simulation(\.js)?$/, reason: "the simulation use case" },
    { pattern: /(^|\/)application\/build-receipt(\.js)?$/, reason: "the receipt builder" },
  ],
  /**
   * The pure engine, and the demonstration files allowed to call it.
   *
   * Each of these must import `require-run`, which the check verifies. The engine
   * returns a result and never a receipt, so this is a permission to compute, not
   * a permission to claim.
   */
  engine: { pattern: /(^|\/)core\/engine\/simulate(\.js)?$/, reason: "the simulation engine" },
  engineAllowed: [
    // "Costs flip the sign of net": a width sweep over committed snapshots. Gated
    // by `requireRun(target.gate)` before the first `simulate`.
    "app/src/pages/judge-lab/check-fee.ts",
  ],
  /** A file allowed to call the engine must also show it consults a gate. */
  gateModule: /(^|\/)core\/engine\/gate\/require-run(\.js)?$/,
};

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
 * `core/engine/il/constant-product.ts` -> `tests/unit/engine/il/constant-product.test.ts`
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
