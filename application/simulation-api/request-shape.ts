/**
 * What every simulation request has in common, whichever route reads it.
 *
 * ## Why this is its own module
 *
 * `POST /api/simulation/run` and `POST /api/simulation/authorize` are two questions about the same
 * document. Both must refuse a body that names a verdict or a deployment policy, both must check
 * the pool and the date the same way, and both must agree on what "a pool address" means. Written
 * twice, those checks drift — and the drift is not cosmetic: the day one route accepted a body
 * carrying `freshnessPolicy` while the other refused it, a client would have a route that reads a
 * policy field, which is precisely the surface this boundary exists to have none of.
 *
 * ## Why the forbidden keys are refused by name rather than dropped
 *
 * Silently ignoring `authorization` would work and would leave the reader of a request log unable
 * to tell an honest client from one probing for a bypass. Naming the field in the refusal makes
 * the attempt visible in the response and the audit trail. The two lists stay separate because
 * they are different findings: a `verdict` is a caller trying to hand in a decision the server
 * computes, while a `freshnessPolicy` is a caller trying to configure the deployment.
 *
 * ## Why the pool and date are checked here as well as by the reader
 *
 * `readSnapshot` builds a filesystem path from both, and `snapshotFilePath` refuses a non-base58
 * pool or a non-date. Those checks are correct but they throw `RangeError`, which reads as a crash
 * rather than a refusal. Checking here means a malformed address is a 400 with a sentence, and the
 * path-building guard remains as the second line it was written to be.
 */

/** Solana base58, the same shape `snapshotFilePath` accepts as a directory name. */
export const POOL = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Keys that assert a decision rather than describe a request.
 *
 * Refusing them is not defensive programming for its own sake: each one is a value the
 * authorization chain is built to compute, so accepting it would restore precisely the forgeable
 * port that `gateRun` replaced.
 */
const VERDICT_KEYS: readonly string[] = [
  "authorization",
  "classification",
  "gate",
  "receipt",
  "resultHash",
  "verdict",
  "authorized",
];

/**
 * Keys that name a **deployment policy or trust anchor** rather than a request.
 *
 * Every one of them is read from `process.env` in `api/simulation/run.ts` and
 * `api/simulation/authorize.ts` and nowhere else, so a body carrying one cannot actually change a
 * decision — it is dropped, and the "drops unknown keys" test pins that.
 *
 * Dropping it silently is still the wrong answer, for the reason `VERDICT_KEYS` exists. A body
 * that posts `freshnessPolicy` is probing for a bypass, and before this list existed the probe
 * left no trace: the run was refused for the real reason (no policy configured) and the attempt
 * looked identical to an honest request.
 *
 * The refusal message must not imply the value *would* have been honoured. It says the field is
 * not an input, because that is true: this boundary has no code path that could read it.
 */
const POLICY_KEYS: readonly string[] = [
  "genesis",
  "genesisHash",
  "cluster",
  "rpcEnv",
  "solanaRpcUrl",
  "trustedRegistryKeys",
  "registryManifestPath",
  "registryRevocationsPath",
  "freshnessPolicy",
  "maxEvidenceAgeDays",
  "programEvidenceAgeDays",
  "clockSkewSeconds",
  "minCommitmentLevel",
  "approvedProviders",
  // Retired, and kept here on purpose. `maxHourlyGapSeconds` used to refuse a run whose
  // hourly series had a hole; that gate was removed because no simulation calculation reads
  // the hourly series. A client that still posts the field is probing for a bypass exactly
  // as before, and it must be refused by name rather than silently ignored — the value is
  // not an input, and now nothing anywhere would honour it even if it were.
  "maxHourlyGapSeconds",
];

/**
 * The sentence for the first decision-bearing or policy-bearing key in `body`, or `null`.
 *
 * `VERDICT_KEYS` is checked first so a body carrying both is reported as the more serious
 * attempt — supplying a verdict is an attack on the decision, supplying a policy is an attempt to
 * configure the deployment.
 */
export function forbiddenKeyIn(body: Readonly<Record<string, unknown>>): string | null {
  const verdict = VERDICT_KEYS.find((key) => key in body);
  if (verdict !== undefined) {
    return (
      `The request carries "${verdict}", but a decision is not an input. Authorization is ` +
      "computed by the server from committed evidence and cannot be supplied by a caller."
    );
  }

  const policy = POLICY_KEYS.find((key) => key in body);
  if (policy === undefined) return null;

  return (
    `The request carries "${policy}", but a deployment policy is not an input. The freshness ` +
    "policy, commitment minimum, approved providers, gap limit, signing keys and cluster are " +
    "configured by the operator in the server environment, and no request field can set them."
  );
}

/**
 * The pool address, or the sentence refusing it.
 *
 * A small function rather than an inline check in each route, because "a request must name a
 * pool" is the same sentence on both and two copies of a refusal sentence is how a product ends
 * up telling a caller two different things about one mistake.
 */
export function poolOf(
  body: Readonly<Record<string, unknown>>,
): { readonly ok: true; readonly pool: string } | { readonly ok: false; readonly reason: string } {
  const pool = body.pool;
  if (typeof pool !== "string" || !POOL.test(pool)) {
    return { ok: false, reason: "The request must name a Solana pool address as a base58 string." };
  }

  return { ok: true, pool };
}

/** The snapshot day, or the sentence refusing it. Shared for the same reason as `poolOf`. */
export function dateOf(
  body: Readonly<Record<string, unknown>>,
): { readonly ok: true; readonly date: string } | { readonly ok: false; readonly reason: string } {
  const date = body.date;
  if (typeof date !== "string" || !DATE.test(date)) {
    return { ok: false, reason: "The request must name a snapshot date as YYYY-MM-DD." };
  }

  return { ok: true, date };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
